import { FENCES, gateFor, GATES, isFence, isGate, lowName } from "../core/fences";
import { variantOf, variantsOf } from "../core/variants";
import { SEARCH_WORDS } from "../core/search-words";
import { fenceNear, CATALOG, CATALOG_BY_ID, CATEGORIES, COUNTERPART, DEFAULT_SIZE, DOOR_STATES, DOOR_VARIANTS, GRID_FEET, MAX_SIZE, SETTINGS, SETTING_BY_ID, SETTING_GROUPS, TERRAINS, TERRAIN_BY_ID, VOID_BRUSH, catalogFor, clamp, clampObject, edgeKey, effSize, feetBetween, findObject, getCell, getEdge, getSetting, isConnector, levelBelow, locateObject, loneSecrets, makeCell, makeMap, makeObject, playerView, publicNumbers, setEdge } from "../core/model";
import type { NamedCreatures } from "../core/model";
import { Library } from "../core/library";
import { DRESS_THEMES, SCATTER_KINDS } from "../core/dress";
import { History } from "../core/history";
import type { ShapeId } from "../core/shapes";
import { Generators } from "../core/generators";
import { Render2D } from "./render2d";
import { Bus, Editor, TOOLS } from "./editor";
import { IO } from "./io";
import { Raycaster } from "./raycaster";
import { PLAYER_HINT, openPrintDialog, shortName, showCopy } from "./print-dialog";
import { MAP_LINK_MAX_CHARS, MAP_LINK_WARN_CHARS, coveredPieces, encodeMapLink, linkPlayerCopy, mapLinksSupported, withoutCovered } from "../core/map-link";
import { openTvMode } from "./tv-mode";
import type { TvKeys } from "./tv-mode";
import { Keeper } from "./earlier-maps";
import { openHome } from "./home-dialog";
import { shapeFinder } from "./shape-finder";
import { isLibraryText } from "../core/personal";
import { MyPrebuilts } from "./my-prebuilts";
import { addPrebuilts, askRemovePrebuilt, myPrebuiltGroups, openRenamePrebuilt, openSavePrebuilt, prebuiltFiles, savePrebuiltsFile, shelfTrouble } from "./prebuilts-dialog";
import type { PrebuiltsKit } from "./prebuilts-dialog";
import { DRESS_HOW, dressPanel, objectModes, picture } from "./dress-panel";
import type { DressPanelKit } from "./dress-panel";
import { platform } from "../platform/index";
import type { PrefKey } from "../platform/types";
import type { Category, CatalogEntry, Cell, Density, DoorState, EdgeType, ObjectProps, Edge, EraseMode, GenOptions, GridMap, HazardLevel, Level, LinkParams, MapObject, Op, SampleMap, Setting } from "../core/types";
import type { AnyPrebuilt, CellPos, CellRect, ClipboardPayload, EditorState, Selection, ThumbEntry, Tool, ToolId, UIApi, WallType } from "./types";

// The members of UI that only this file (and main.js, the tests and the e2e scripts) use; the others are UIApi's.
interface UISelf extends UIApi {
  openHelp(): void; openPrefs(): void; openShare(): void; closeModal(): boolean; refreshAll(): void; goFirstPerson(cell?: CellPos | null): void;
  handoff3d(): boolean; creaturesHandoff(map: GridMap): Record<string, CreatureHandoff> | null;
}
/** One creature type as the 3D viewer is handed it: its picture and its billboard dimensions. */
interface CreatureHandoff { picture: string; w: number | undefined; height: number; lift: number }
// Every element this file looks up by a fixed id, with the tag index.html gives it. Other ids (built here, or looked up through a variable) are plain HTMLElement.
interface PageIds {
  app: HTMLDivElement; btnAddLevel: HTMLButtonElement; btnFile: HTMLButtonElement; btnHelp: HTMLButtonElement; btnHome: HTMLButtonElement; btnLeft: HTMLButtonElement; btnLevel: HTMLButtonElement;
  btnLevelElev: HTMLElement; btnLevelName: HTMLElement; btnMapMenu: HTMLButtonElement; btnPrefs: HTMLButtonElement; btnRedo: HTMLButtonElement; btnSave: HTMLButtonElement;
  btnSettingPart: HTMLButtonElement; btnShare: HTMLButtonElement; btnStyle: HTMLButtonElement; btnUndo: HTMLButtonElement; btnView2d: HTMLButtonElement;
  btnView3d: HTMLButtonElement; btnViewFp: HTMLButtonElement; catalog: HTMLDivElement; catalogCount: HTMLSpanElement; catalogSearch: HTMLInputElement;
  catalogSection: HTMLElement; catalogTitle: HTMLElement; cv: HTMLCanvasElement; fileMenu: HTMLDivElement; left: HTMLElement; levelActs: HTMLDivElement;
  levelMenu: HTMLDivElement; levelMenuCap: HTMLDivElement; levelPick: HTMLDivElement; levelProps: HTMLDivElement; levelsSection: HTMLElement;
  libCloseAll: HTMLButtonElement; libOpenAll: HTMLButtonElement; lvCount: HTMLSpanElement; lvRows: HTMLDivElement; mapBar: HTMLSpanElement; mapChip: HTMLDivElement;
  mapChipName: HTMLElement; mapChipSetting: HTMLSpanElement; mapChipThumb: HTMLCanvasElement; mapMenu: HTMLDivElement; mapMenuCap: HTMLDivElement;
  mapMenuSetting: HTMLElement; mapProps: HTMLDivElement; mapSection: HTMLElement; mbChoice: HTMLSpanElement; mbKeys: HTMLSpanElement; mbShow: HTMLSpanElement;
  mbTool: HTMLSpanElement; modalRoot: HTMLDivElement; nowHow: HTMLParagraphElement; nowOptions: HTMLDivElement; nowSection: HTMLElement; nowTitle: HTMLHeadingElement;
  optHow: HTMLParagraphElement; optSection: HTMLElement; optTitle: HTMLHeadingElement; props: HTMLDivElement; quickTools: HTMLDivElement; rail: HTMLElement;
  selSection: HTMLElement; settingMenu: HTMLDivElement; stHover: HTMLSpanElement; stSave: HTMLSpanElement; stTool: HTMLSpanElement; stZoom: HTMLSpanElement;
  stage: HTMLElement; status: HTMLElement; styleMenu: HTMLDivElement; toasts: HTMLDivElement; toolOptions: HTMLDivElement;
}
/** The tool's current choice for the right side of the map bar: either a label, a name and a picture, or a ready-made control (the Erase tool's buttons). */
interface ToolChoice { key: string; label?: string; name?: string; icon?: () => Node | null; node?: () => HTMLElement }
/** The Style button's pictures: the map's setting they were drawn for, and one canvas per style. */
interface StyleThumbs { setting: string | null; byStyle: Record<string, HTMLCanvasElement> }
/** The open Bird's-eye view: its frame, the map object it was handed, the level it shows, and the ids and names of the levels it was handed, in order. */
interface View3D { box: HTMLDivElement; frame: HTMLIFrameElement; map: GridMap; levelId: string; ids: string[]; names: string; choices: number }
/** What the Share dialog can honestly offer for the open map. */
interface ShareCase { kind: "hand" | "exact" | "edited"; hash?: string | null }
/** A link row of the Share window: its link is being made, is ready with its whole address, or cannot be made, with the reason in a sentence.
    original: the link is the short link to the generated layout, because no link can carry the edits. Its text is why, or "". */
type LinkOffer = { state: "making" } | { state: "ready"; link: string; original?: string } | { state: "no"; why: string };
type ShareWay = "players" | "link" | "file" | "image";
/** The browser preferences kept under gridwalk.<key> in localStorage. */
type StoreKey = "reduceMotion" | "ambienceVolume" | "fpDetail" | "fpMouse" | "levels3d" | "fpSmooth" | "ambience" | "style" | "panel" | "collapsed" | "libOpen" | "newMapStarter" | "readings" | "namedCreatures" | "tvScale";
/** The side panels the rail opens, besides a drawing tool's own panel. */
type SidePanel = "levels" | "setting" | "map";
type PanelKey = ToolId | SidePanel;
/** The messages the page sends to the Bird's-eye frame. */
type Msg3d = { type: "gridwalk:levels"; layout: "side" | "stacked" } | { type: "gridwalk:level"; id: string; n: number } | { type: "gridwalk:leave"; view: EditorState["view"] }
  | { type: "gridwalk:key"; key: string } | { type: "gridwalk:fly" | "gridwalk:photo" | "gridwalk:stop" };
/** What the 3D viewer is handed through localStorage. at is dropped on the second try, player when it does not fit. */
interface Handoff3d { at?: number; level: number; json: string; creatures?: Record<string, CreatureHandoff>; player?: string | null; playerRule?: number }
// The element $(id) returns: the one PageIds names for a fixed id, else a plain HTMLElement.
type PageElement<K extends string> = K extends keyof PageIds ? PageIds[K] : HTMLElement;
// The attributes h() takes: any name, with the handlers this file passes typed so their event parameter is known.
interface HAttrs { [name: string]: unknown; onclick?: ((ev: MouseEvent) => void) | null; oncontextmenu?: (ev: MouseEvent) => void; ondblclick?: (ev: MouseEvent) => void; onsubmit?: (ev: SubmitEvent) => void }

/* ======================================================================
   SECTION: UI
   DOM panels around the canvas: top bar, tool palette, object catalog,
   panel and rail, status readout, modals, messages and keyboard
   shortcuts. The UI reads Editor.state and calls Editor commands; it never
   edits the map directly.
   ====================================================================== */
const UI: UISelf = (() => {
  const $ = <K extends string>(id: K) => document.getElementById(id) as PageElement<K>;
  function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: HAttrs | null, ...kids: unknown[]): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") el.className = v as string;
      else if (k === "text") el.textContent = v as string;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v as EventListener);
      else if (k in el && k !== "list") (el as HTMLElement & Record<string, unknown>)[k] = v;
      else el.setAttribute(k, v === true ? "" : (v as string));
    }
    for (const kid of kids.flat(3)) if (kid != null && kid !== false) el.append((kid as Node).nodeType ? (kid as Node) : document.createTextNode(String(kid)));
    return el;
  }
  const S = () => Editor.state;
  const TOOL_ICONS: Record<ToolId, string> = {
    select: "M3 2l9.5 5-4 1.5L7 13z", brush: "M10.5 2.5l3 3-6.5 6.5-3.5.5.5-3.5z", room: "M3 3h10v10H9.5M6.5 13H3V3",
    wall: "M2 4h12v8H2zM2 8h12M8 4v4M5 8v4M11 8v4", door: "M4 14V2h8v12M2 14h12M9.6 8.2v.6", object: "M3 5l5-3 5 3v6l-5 3-5-3zM3 5l5 3 5-3M8 8v6",
    prefab: "M2 7.5l6-4.5 6 4.5V14H2zM6.5 14v-3.5h3V14M2 3h3M3.5 1.5v3",
    measure: "M2 11.5l9.5-9.5 2.5 2.5L4.5 14zM5 9l1.5 1.5M7 7l1.5 1.5M9 5l1.5 1.5",
    erase: "M9.5 2.5l4 4-6.5 6.5H4.5l-2-2zM6 6l4 4M7 13h7",
  };
  const genPrefs: { density: Density; hazards: HazardLevel } = { density: "normal", hazards: "normal" };
  /** The share-link parameters of each generation of one map object, the oldest first. Any other way of getting a map (a file, a sample, a blank map)
      brings another object, so they stop counting. step: the first op of the undo step that made the layout, or null when the map came that way. */
  let gens: { map: GridMap; params: LinkParams; step: Op | null }[] = [];
  /** The map that the open Share window offers, or null with no such window. */
  let sharedMap: GridMap | null = null;
  /** The layout whose Objects and Hazards the Map panel took last (showGen). */
  let shownGen: LinkParams | null = null;
  /** Objects and Hazards in the Map panel follow the layout that is open. They are taken once for each layout, so a choice that the DM makes afterwards stays
      until another layout is open. A map with no known layout (a file, a sample, a blank map) changes nothing. */
  function showGen() {
    const gen = lastGen(S().map);
    if (gen === shownGen) return;
    shownGen = gen;
    if (!gen) return;
    genPrefs.density = gen.density || "normal"; genPrefs.hazards = gen.hazards || "normal";
    for (const [id, value] of [["gen-density", genPrefs.density], ["gen-hazards", genPrefs.hazards]]) { const el = document.getElementById(id) as HTMLSelectElement | null; if (el) el.value = value; }
  }
  /** Call it right after the generation: the newest undo step is then the one that made the layout, and a map that was just set has none. */
  function rememberGen(params: Partial<LinkParams> | null) {
    const map = S().map;
    gens = params ? gens.filter((g) => g.map === map).concat({ map, params: Object.assign({}, params) as LinkParams, step: History.newest() }) : [];
    showGen(); // the panel was drawn when the map arrived, before this was known
  }
  /** The parameters of the layout that the open map has now: those of the newest generation that Undo has not taken back, or null. */
  function lastGen(map: GridMap): LinkParams | null {
    for (let i = gens.length - 1; i >= 0; i--) if (gens[i].map === map && !(gens[i].step && History.undone(gens[i].step!))) return gens[i].params;
    return null;
  }
  let catalogKey = "", propsKey = "", binders: (() => void)[] = [], modalCleanup: (() => void) | null = null, saveStatus = { text: "", warn: false }, flash: string | null = null, flashHolds: (() => boolean) | undefined, bannerHolds: (() => boolean) | undefined, flashTimer: ReturnType<typeof setTimeout> | null = null, linkLevelChoice: string | null = null;
  const collapsed = new Set<string>();
  // The library's kinds (Furniture, Doors, ...) and prebuilt groups start folded; the ones opened are kept here (gridwalk.libOpen).
  const libOpen = new Set<string>();
  // The preference store gives null for a key that is not there, and JSON.parse(null) reads it as the text "null", which is null: the code relies on that.
  const prefKey = (k: StoreKey) => ("gridwalk." + k) as PrefKey;
  const store = { get(k: StoreKey): unknown { try { return JSON.parse(platform.prefs.get(prefKey(k)) as string); } catch (e) { return null; } }, set(k: StoreKey, v: unknown) { try { platform.prefs.set(prefKey(k), JSON.stringify(v)); } catch (e) { /* optional */ } }, del(k: StoreKey) { try { platform.prefs.remove(prefKey(k)); } catch (e) { /* optional */ } } };
  // Reduce motion: "on" or "off" in storage once the player chooses; absent means follow the system setting.
  const systemReducesMotion = () => { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };
  const ownReduceMotion = () => { const v = store.get("reduceMotion"); return v === "on" || v === "off" ? v : null; };
  const reduceMotionOn = () => { const v = ownReduceMotion(); return v ? v === "on" : systemReducesMotion(); };
  // Speed readings in Walk and Bird's-eye ("on" or "off", absent means off): frames each second and drawing counts. A browser preference.
  const readingsOn = () => store.get("readings") === "on";
  /** "Creatures you named": what a Player copy and the standees show for one ("number", the default, or "nothing"). One browser preference for every dialog that asks, never map data.
      value() reads the control, so a choice holds even where the browser refuses to store it. */
  const namedPref = (): NamedCreatures => (store.get("namedCreatures") === "nothing" ? "nothing" : "number");
  function namedPick(id: string, onPick?: () => void) {
    const pick = h("select", { id }, h("option", { value: "number", text: "Show a number" }), h("option", { value: "nothing", text: "Show nothing" }));
    pick.value = namedPref();
    pick.onchange = () => { store.set("namedCreatures", pick.value); renderProps(); onPick?.(); }; // the creature's panel says what players see
    return { pick, label: h("label", { for: id }, "Creatures you named", pick), value: () => pick.value as NamedCreatures };
  }
  /** The label players see for a creature, from its number in publicNumbers. */
  const playersSee = (o: MapObject, n: number | null | undefined) => (n ? CATALOG_BY_ID[o.typeId].name + " " + n : "No label");
  /* A creature the DM named has no number of its own in the map, so deleting or renaming another one can change the number players see for it. The status line then
     says so, as two pictures of one fight would show it. An action emits several changes, so the numbers are compared once, when it is over. */
  let numbered: { map: GridMap; level: string; seen: Map<string, { label: string; n: number | null }> } | null = null, comparing = false;
  function compareNumbers() {
    if (comparing) return;
    comparing = true;
    void Promise.resolve().then(() => {
      comparing = false;
      const map = S().map, L = Editor.level(), before = numbered, now = publicNumbers(L);
      numbered = { map, level: L.id, seen: new Map([...now].map(([o, n]) => [o.id, { label: o.props.label, n }])) };
      if (!before || before.map !== map || before.level !== L.id) return;
      const moved = [...now].filter(([o, n]) => { const was = before.seen.get(o.id); return was && o.props.label.trim() && was.label === o.props.label && was.n !== n; });
      const short = (s: string) => (s.length > 24 ? s.slice(0, 23).trim() + "…" : s), said = moved.slice(0, 2).map(([o, n]) => short(o.props.label) + " as " + playersSee(o, n)), more = moved.length - said.length;
      if (said.length && namedPref() === "number") toast("Players now see " + (more ? said.join(", ") + " and " + more + " more with a new number." : said.join(" and ") + "."));
    });
  }
  // First-person detail ("normal" or "high", absent means high) and smooth scaling ("on" or "off", absent means off): browser preferences, never map data.
  // Sound in Walk ("on" or "off", absent means off) and its volume (0 to 100, absent means 50): browser preferences, never map data.
  const ambienceVolPref = () => { const v = store.get("ambienceVolume"); return typeof v === "number" && v >= 0 && v <= 100 ? Math.round(v) : 50; };
  const fpDetailPref = () => (store.get("fpDetail") === "normal" ? "normal" : "high");
  // Mouse look in Walk: "drag" (the default since 2026-12-11, the owner's choice to try) or "lock". Chosen in the Walk bar; a browser
  // preference, never map data. A saved choice wins over the default.
  const fpMousePref = () => (store.get("fpMouse") === "lock" ? "lock" : "drag");
  const levels3dPref = () => (store.get("levels3d") === "side" ? "side" : "stacked"); // Bird's-eye: levels stacked or side by side

  /* ---------------- top bar ---------------- */
  /** The Levels panel's list and the level button on the map. The list has one line per level, its elevation on the right. It runs with renderTopbar on every edit,
      so it only rebuilds the lines when a name, an elevation, the current level or the count changed (an open menu keeps its row). */
  let levelsKey = "";
  function renderLevels() {
    const st = S(), key = st.levelIndex + "|" + st.map.levels.map((L) => L.name + "\u0001" + L.elevation).join("\u0002");
    if (key === levelsKey) return;
    levelsKey = key;
    // The list changed under an open level menu (an undo through it, say): close it, so it never acts on the wrong level.
    if (menuEl === $("levelMenu")) closeMenu();
    const elev = (L: Level) => (L.elevation >= 0 ? "+" : "") + L.elevation + " ft";
    $("lvCount").textContent = String(st.map.levels.length);
    $("lvRows").replaceChildren(...st.map.levels.map((L, i) => h("button", {
      class: "lv" + (i === st.levelIndex ? " on" : ""), type: "button", "data-i": String(i), "aria-haspopup": "menu", "aria-expanded": "false", "aria-current": i === st.levelIndex ? "true" : "false",
      title: L.name + ", " + elev(L) + ". Right-click to rename, move, duplicate or delete it. Double-click to rename.",
      onclick: () => pickLevel(i),
      oncontextmenu: (ev) => { ev.preventDefault(); openLevelMenu(i); },
      ondblclick: () => { Editor.select(null); openPanel("levels"); renderProps(true); const f = $("prop-level-name") as HTMLInputElement; if (f) { f.focus(); f.select(); } },
    }, h("span", { text: L.name }), h("small", { text: elev(L) }))));
    const on = $("lvRows").querySelector(".lv.on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
    // The level button on the map names the level on screen.
    const L = st.map.levels[st.levelIndex];
    $("btnLevelName").textContent = L.name; $("btnLevelElev").textContent = elev(L);
    $("btnLevel").title = L.name + ", " + elev(L) + ", level " + (st.levelIndex + 1) + " of " + st.map.levels.length + ". Click to switch level or to manage levels.";
    if (menuEl === $("levelPick")) fillLevelPick();
    // The Levels panel's buttons act on the current level; the ends of the list and a one-level map turn some off.
    const n = st.map.levels.length, i = st.levelIndex;
    for (const b of $("levelActs").querySelectorAll("button")) {
      const off = (b.dataset.act === "up" && i === 0) || (b.dataset.act === "down" && i === n - 1) || (b.dataset.act === "del" && n < 2);
      if (off) b.setAttribute("aria-disabled", "true"); else b.removeAttribute("aria-disabled");
    }
  }
  /** The level button's list: one line per level, then Manage levels, which opens the Levels panel. */
  function fillLevelPick() {
    const st = S(), elev = (L: Level) => (L.elevation >= 0 ? "+" : "") + L.elevation + " ft";
    $("levelPick").replaceChildren(...st.map.levels.map((L, i) => h("button", { class: "mi", type: "button", role: "menuitem", "data-i": String(i), "aria-current": i === st.levelIndex ? "true" : "false",
      onclick: () => { closeMenu(); pickLevel(i); } }, h("span", { text: L.name }), h("small", { text: elev(L) }))),
      h("hr"), h("button", { class: "mi", type: "button", role: "menuitem", id: "btnManageLevels", text: "Manage levels…", onclick: () => { closeMenu(); openPanel("levels"); } }));
  }
  /** The menu for one level. A right-click makes it the current level first (as in the design), so every action works on the current level
      through the same Editor functions as the Levels panel's buttons. */
  function openLevelMenu(i: number) {
    if (i !== S().levelIndex && !pickLevel(i)) return;
    const row = $("lvRows").querySelector<HTMLElement>('.lv[data-i="' + i + '"]'), menu = $("levelMenu");
    if (!row) return;
    closeMenu();
    const map = S().map, n = map.levels.length, L = map.levels[i];
    $("levelMenuCap").replaceChildren(h("b", { text: L.name }), " · level " + (i + 1) + " of " + n);
    menu.dataset.levelId = L.id; // its items act on this level only (levelMenuAction checks it)
    const set = (act: string, disabled: boolean, why: string) => { const b = menu.querySelector<HTMLElement>('[data-act="' + act + '"]')!; b.setAttribute("aria-disabled", disabled ? "true" : "false"); b.title = disabled ? why : ""; };
    set("up", i === 0, "This is the top level in the list."); set("down", i === n - 1, "This is the last level in the list.");
    set("del", n < 2, "A map needs at least one level.");
    menu.hidden = false;
    const r = row.getBoundingClientRect(), w = menu.offsetWidth, hh = menu.offsetHeight;
    menu.style.left = Math.max(8, Math.min(r.right + 6, window.innerWidth - w - 8)) + "px";
    menu.style.top = Math.max(8, Math.min(r.top, window.innerHeight - hh - 8)) + "px";
    row.setAttribute("aria-expanded", "true");
    hoverCard.hide(true);
    menuEl = menu; menuAnchor = row; menuOpener = row.tabIndex >= 0 ? row : null;
    // As in toggleMenu: focus goes into the menu, so its keys reach it instead of the editor or the walker
    const first = menu.querySelector<HTMLElement>('.mi:not([aria-disabled="true"])');
    if (first) first.focus({ preventScroll: true });
  }
  /** A click on a line of the levels list. While walking, the walker goes to that level too, so the list always names the level you
      see: on the same spot when it has floor there, else where Walk would start on that level. Returns false when it could not go. */
  function pickLevel(i: number) {
    // A pick by hand wins over the walker in Bird's-eye. It goes to the 3D picture also when the map shows that level already: the walker may be
    // climbing away from it, or be on another level while the map waits.
    arrival = null; lost = null;
    if (view3d) view3d.levelId = ""; // renderBirdBar sends it
    if (S().mode !== "fp") { Editor.setLevel(i); return true; }
    const walked = Raycaster.walked(); // by id: an index can point at another level after a move (Editor.syncWalk keeps both in step)
    if (walked && S().map.levels[i].id === walked.id) { if (i !== S().levelIndex) Editor.setLevel(i, true); return true; }
    const from = S().levelIndex;
    Editor.setLevel(i, true);
    const start = Editor.walkStart();
    if (!start) { Editor.setLevel(from, true); toast(Editor.state.map.levels[i].name + " has no floor to stand on yet. Draw some on the Map view first.", "error"); return false; }
    Raycaster.goToLevel(i, start);
    return true;
  }
  function openRenameLevel() {
    const L = Editor.level(), id = L.id;
    const input = h("input", { id: "rename-level", type: "text", value: L.name || "", placeholder: "Level", autocomplete: "off", "data-autofocus": true });
    const done = () => { closeModal(); Editor.setProp(id, "name", input.value.trim() || "Level"); };
    openModal([
      h("h1", { text: "Rename level" }),
      h("p", { text: "Undo (Ctrl+Z) brings the old name back." }),
      // A form, so Enter renames by the browser's own submit, as in Rename map.
      h("form", { class: "name-row", onsubmit: (ev) => { ev.preventDefault(); done(); } }, h("label", { class: "wide", for: "rename-level" }, "Level name", input)),
      h("div", { class: "foot" }, btn("Cancel", closeModal), h("button", { class: "btn primary", type: "button", id: "rename-level-ok", text: "Rename", onclick: done })),
    ]);
    input.select();
  }
  function levelMenuAction(act: string) {
    if (Editor.level().id !== $("levelMenu").dataset.levelId) { toast("That level changed. Right-click it again."); return; } // code review on PR 71
    levelAct(act);
  }
  /** One action on the current level, from its right-click menu or the Levels panel's buttons. */
  function levelAct(act: string) {
    if (act === "rename") openRenameLevel();
    else if (act === "up") Editor.moveLevel(-1);
    else if (act === "down") Editor.moveLevel(1);
    else if (act === "dup") Editor.duplicateLevel();
    else if (act === "del") {
      // While walking, the menu acts on the walked level (openLevelMenu walks there first), so Walk ends and Editor.syncWalk says why.
      const name = Editor.level().name, walking = S().mode === "fp";
      if (Editor.deleteLevel() && !walking) toast("Deleted " + name + ". Undo brings it back.");
    }
  }
  let chipThumbKey = "";
  function renderTopbar() {
    const st = S();
    $("btnUndo").disabled = !History.canUndo(); $("btnRedo").disabled = !History.canRedo();
    if (view3d && view3d.map !== st.map) { view3d.box.remove(); view3d = null; }
    for (const [id, on] of [["btnView2d", st.mode === "2d" && !view3d], ["btnView3d", !!view3d], ["btnViewFp", st.mode === "fp"]] as [string, boolean][]) { $(id).classList.toggle("on", on); $(id).setAttribute("aria-pressed", on ? "true" : "false"); }
    renderMapChip();
    renderMapBar();
    renderLevels();
    renderLeftView();
    renderRail();
    renderQuick();
  }
  /** The name of the map's setting. A setting from a newer version has no name here, and the map only borrows Dungeon's look, so it is not called Dungeon. */
  const settingName = (map: GridMap) => (SETTING_BY_ID[map.settingId] ? getSetting(map.settingId).name : "Unknown setting");
  /** The map chip. This runs on every edit, so it only touches the page when the name, setting or style changed. */
  function renderMapChip() {
    const st = S(), name = st.map.name || "Untitled map", setting = getSetting(st.map.settingId);
    if ($("mapChipName").textContent !== name) { $("mapChipName").textContent = name; $("btnMapMenu").title = name + ": rename the map or change its setting"; }
    const key = st.map.settingId + ":" + st.styleId, known = !!SETTING_BY_ID[st.map.settingId];
    if (key === chipThumbKey) return;
    chipThumbKey = key;
    settingPreview($("mapChipThumb"), setting, st.styleId);
    $("mapChipSetting").textContent = settingName(st.map);
    $("btnSettingPart").title = (known ? "Setting: " + setting.name : "Unknown setting: " + st.map.settingId + ". It looks like " + setting.name + " in this version") + ". One setting covers the whole map and every level. Click to change it; nothing you drew is lost.";
  }
  /** The setting picker under the map chip. The map chip's right part, its menu's Change setting and the rail's Setting item
      all call this. It is one of the drop-down menus (toggleMenu, closeMenu), so a click outside or Esc closes it. */
  let settingPanelStyle: string | null = null;
  function openSettingPicker() {
    // toggleMenu closes the panel when it is already open, so the rail's Setting item works as a toggle too.
    toggleMenu($("settingMenu"), $("mapChip"), fillSettingPicker);
    if (menuEl === $("settingMenu")) {
      $("settingMenu").querySelector(".setscroll")!.scrollTop = 0;
      const on = $("settingMenu").querySelector(".setting-card.on"); // toggleMenu focused it; show it, as near the top as it can be
      if (on) on.scrollIntoView({ block: "nearest" });
    }
  }
  /** Fills the panel. The 33 previews are drawn once per map style and kept in the panel, so opening it again draws nothing;
      only the current setting's mark and the heading line change each time. */
  function fillSettingPicker() {
    const st = S(), menu = $("settingMenu"), cur = getSetting(st.map.settingId), n = st.map.levels.length;
    if (settingPanelStyle !== st.styleId) {
      settingPanelStyle = st.styleId;
      const cards = SETTING_GROUPS.map((g) => h("div", {}, h("div", { class: "set-group", text: g }),
        h("div", { class: "settings" }, SETTINGS.filter((s) => s.group === g).map((s) => settingCard(s, st.styleId, { compact: true, w: 252, h: 126, title: s.name + ": " + s.blurb, onclick: () => pickSetting(s.settingId) })))));
      menu.replaceChildren(
        h("div", { class: "setcap" }, h("div", { id: "setcapLine" }),
          h("ul", {}, ["Floors and walls: the colours and textures", "The objects the library offers first", "The first-person look: light, fog, and the ceiling or sky"].map((t) => h("li", { text: t })), h("li", { class: "keep", text: "Changing it keeps everything you drew, and every object stays in the library." }))),
        h("div", { class: "setscroll" }, cards));
    }
    const known = !!SETTING_BY_ID[st.map.settingId];
    if (!known) $("setcapLine").replaceChildren("This version does not know the map's setting, ", h("b", { text: st.map.settingId }), ". It draws the map like " + cur.name + ", and saving keeps the setting. Choosing one below replaces it for the whole map. It changes:");
    else $("setcapLine").replaceChildren(h("b", { text: cur.name }), " is the setting for the whole map, " + (n === 1 ? "its one level" : "all " + n + " levels") + ". It changes:");
    menu.querySelectorAll<HTMLElement>(".setting-card").forEach((c) => { const on = c.dataset.setting === st.map.settingId; c.classList.toggle("on", on); c.setAttribute("aria-pressed", on ? "true" : "false"); });
    // scrollTop is reset by openSettingPicker once the panel is shown; a hidden panel ignores it
  }
  function pickSetting(settingId: string) {
    closeMenu();
    if (settingId === S().map.settingId) return;
    Editor.setSetting(settingId);
    toast("The whole map now uses " + getSetting(settingId).name + ". Everything you drew stays. Ctrl+Z undoes it.");
  }

  /* ---------------- the tool and its keys, on the line along the bottom (menu plan slices 3 and 6; rail layout) ----------------
     Map view: the tool, its keys as key-caps, the tool's choice, the Show buttons and the Style dropdown.
     Walk: "Walk", its keys, and the mouse mode. Bird's-eye (slice 7): its keys, the level layout, Refresh and New tab. */
  // [value, label in the panel, label in the bar, the bar's label when the window is narrow, what a drag removes]
  const ERASE_CHOICES: [EraseMode, string, string, string, string][] = [
    ["all", "Everything", "Everything", "All", "Floor, objects, and any wall or door left with no floor beside it"],
    ["floor", "Floor only", "Floor", "Floor", "Floor, and any wall or door left with no floor beside it. Objects stay"],
    ["walls", "Walls and doors", "Walls, doors", "Walls", "Every wall, door, window, fence and secret door in the area and on its edge. Floor and objects stay"],
    ["objects", "Objects only", "Objects", "Objects", "Objects whose top-left square is in the area. Floor, walls and doors stay"],
  ];
  const WINDOW_LABELS: Record<string, string> = { "": "Plain window", slit: "Arrow slit", stained: "Stained glass" }; // the window types; the key is the edge's variant ("" is null)
  const WINDOW_NOTES: Record<string, string> = { "": "A pane of glass in the wall.", slit: "A narrow slit in a thick wall, for arrows.", stained: "Coloured panes held by lead." };
  const FENCE_NOTES: Record<string, string> = { fence: "Posts and rails, about waist high.", railing: "Thin iron bars with a rail on top, for a balcony, a bridge or a grave.", hedge: "A low row of bushes, for a garden or a field." };
  const FENCE_CARDS: Record<string, string> = { fence: "Wooden", railing: "Railing", hedge: "Hedge" }; // one word each on the small cards, so that no wide letters break a name in two; everything else says the names of FENCES
  /** What a click on an edge does, by the Wall tool's card. */
  const WALL_CLICKS: Record<WallType, string> = { wall: "add a wall", window: "add a window", fence: "add a fence", secret: "add a secret door", erase: "take it away" };
  const WALL_TYPES: Record<WallType, string> = { wall: "Wall", window: "Window", fence: "Fence", secret: "Secret", erase: "Erase" }; // the same words as the Wall tool's cards in the panel
  // The line under the Wall tool's cards. Windows stop walkers but not sight (edgeBlocksSight); player copies draw a secret door as a wall, or in a fence as a piece of that fence (playerView).
  const WALL_HINTS: Record<WallType, string> = {
    wall: "A solid wall along the lines between squares that you drag over.",
    window: "A wall you can see through, in first person too. Nobody can walk through it. Pick the kind of window below.",
    fence: "A low fence between two squares. Everyone can see over it, and nobody can walk through it. Pick the kind of fence below. For a gate, choose Door, then\u00a0Gate.",
    secret: "A secret door. Player copies show it as a plain wall, or in a fence as more fence. At an open drop with nothing drawn beside it, they leave it\u00a0out.",
    erase: "Removes every wall, window, fence, door and secret door along your drag.",
  };
  const SHOW_OPTS: { key: "showGrid" | "showLight" | "showGhost"; name: string; k: string; tip: string; icon: string }[] = [
    { key: "showGrid", name: "Grid", k: "G", tip: "Draw the 5-foot grid lines.", icon: "M2.5 2.5h11v11h-11zM6.2 2.5v11M9.8 2.5v11M2.5 6.2h11M2.5 9.8h11" },
    { key: "showLight", name: "Light", k: "L", tip: "Draw the glow of torches, braziers and fires.", icon: "M8 1.8c2.4 2.6 3.8 4.4 3.8 6.9a3.8 3.8 0 0 1-7.6 0c0-1.6.8-2.8 1.6-3.6.2 1.3.8 2.1 1.6 2.4C7.2 5.6 7.4 3.7 8 1.8z" },
    { key: "showGhost", name: "Below", k: "H", tip: "Draw the level below as a faint ghost wherever this level has no floor.", icon: "M8 2l6 3.3L8 8.6 2 5.3zM2 8.3l6 3.3 6-3.3M2 11.3l6 3.3 6-3.3" },
  ];
  const STYLE_INFO: Record<string, string> = {
    tactical: "Clean grid, flat colours. Best for the table.",
    parchment: "Ink on old paper with a hatched edge. Best for handouts.",
    painted: "Textured floors and soft shadows. Best on a screen.",
    print: "White paper, pale floors and black walls. Light pools are off.",
  };
  const toolSvg = (id: ToolId) => '<svg class="i" viewBox="0 0 16 16"><path d="' + TOOL_ICONS[id] + '"/></svg>';
  /** "Shift+drag" becomes two key-caps joined by "+", then what it does. */
  const keyCaps = (keys: string, plus: () => unknown) => keys.split("+").map((k, i) => [i ? plus() : null, h("kbd", { text: k })]);
  /** A tool's keys. The Wall tool's first one follows its card. */
  const toolKeys = (tool: Tool): Tool["keys"] => tool.id === "wall" ? [[tool.keys[0][0], WALL_CLICKS[S().wallType]], ...tool.keys.slice(1)] : tool.keys;
  const keyChip = ([keys, what]: [string, string]) => h("span", {}, keyCaps(keys, () => "+"), what);
  const hasBelow = () => !!levelBelow(S().map, Editor.level());
  /** Below only means something when the map has a second level, so with one level the bar does not offer it at all. */
  const multiLevel = () => S().map.levels.length > 1;
  const SELECT_CHOICES: [boolean, string, string][] = [
    [false, "Objects", "A drag on the map selects the objects in it"],
    [true, "Area", "A drag on the map marks an area of squares: floor, walls, doors and objects together"],
  ];
  /** "6 x 4 squares, 30 x 20 ft". */
  const areaSize = (a: CellRect, feet: number) => { const w = a.x1 - a.x0 + 1, d = a.y1 - a.y0 + 1; return (w * d === 1 ? "1 square, " : w + " x " + d + " squares, ") + w * feet + " x " + d * feet + " ft"; };
  /** The Select tool's line while a drag marks an area. */
  const AREA_HINT = "Drag to mark an area. Drag inside it to move it, R turns it, and Esc clears it. Shift+drag marks a new one.";
  const AREA_KEYS: [string, string][] = [["Drag", "mark an area"], ["Drag inside", "move it"], ["R", "turn"], ["Esc", "clear"]];
  /** "Pine table": an object's name with the colour or material that was chosen for it, or its name alone for the default. */
  const lookName = (e: CatalogEntry, variant?: string) => { const v = variantOf({ typeId: e.typeId, props: { variant } }); return v ? joined(v.name + " " + e.name.toLowerCase()) : e.name; };
  /** The last two words stay together, so that no line ends the text with one word. */
  const joined = (text: string) => text.replace(/ (?=\S+$)/, "\u00a0");
  /** What the next object of this type gets, or undefined when nothing was chosen. */
  const nextLook = (e: CatalogEntry): string | undefined => S().variants[variantsOf(e.typeId)?.id ?? ""];
  /** The picture cards for the colour or material of an object (src/core/variants.ts), or nothing for an object that has no choice. current: what is chosen now, or null when several objects differ.
      next: the cards are for the next ones placed, so the line above them says so, and they are small. The second value marks the current card again, so the cards stay where they are, and with them the keyboard, when a choice is made. */
  function variantCards(e: CatalogEntry | undefined, current: () => string | null, pick: (id: string) => void, next = false): [HTMLElement[], () => void] {
    const set = e && variantsOf(e.typeId);
    if (!set) return [[], () => {}];
    const label = next ? joined(set.label + " of the next " + e.name.toLowerCase()) : set.label;
    const cards = set.list.map((v) => {
      const pic = h("canvas", { width: 156, height: 156, "aria-hidden": "true", style: next ? "width:48px" : null }), name = v.name + " " + e.name.toLowerCase();
      Render2D.thumb(pic, e, S().map.settingId, { variant: v.id });
      return h("button", { type: "button", class: "cat-item", "data-variant": v.id, "aria-label": name, title: name, onclick: (ev) => { if (ev.detail < 2) pick(v.id); } }, pic, h("span", { text: v.name }));
    });
    const mark = () => { const now = current(); for (const b of cards) { const on = b.dataset.variant === now; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); } };
    mark();
    return [[h("span", { class: "opt-label above", text: label }), h("div", { class: "cat-grid", role: "group", "aria-label": label, style: next && cards.length < 5 ? "grid-template-columns:repeat(4,minmax(0,1fr))" : null }, cards)], mark];
  }
  /* The cards for the next objects placed stay in view at the bottom of the panel, over the end of the list. Coming and going there, they never move the list under the pointer, and a pick far down the list shows them too.
     A card takes no second click of a double click: its first click may have been on an object that the cards then covered. */
  const looks = h("div", { id: "looks", style: "position:sticky;bottom:0;z-index:2;margin:0 -12px -12px;padding:6px 12px 8px;background:var(--panel);border-top:1px solid var(--line)" });
  let looksKey: string | null = null, markLook = () => {}, looksRoom = 0;
  function renderLooks() {
    const st = S(), e = panel === "object" ? CATALOG_BY_ID[st.objectTypeId] : undefined, set = e && variantsOf(e.typeId), key = set ? e.typeId + ":" + st.map.settingId : "";
    looks.hidden = panel !== "object"; // the Prebuilts list has none
    if (key === looksKey) { markLook(); return; }
    looksKey = key;
    const left = $("left"), at = left.scrollTop;
    const [els, mark] = variantCards(e, () => nextLook(e!) || "", (v) => { if (S().tool !== "object") Editor.setTool("object"); Editor.setOption("variants", { ...S().variants, [set!.id]: v }); }, true);
    markLook = mark; looks.replaceChildren(...els); looks.style.visibility = set ? "" : "hidden";
    // The list keeps the same room below its last row, so that it does not slip down when it is scrolled to its end and the cards go.
    const tall = looks.offsetHeight; looksRoom = Math.max(looksRoom, tall);
    looks.style.marginTop = looksRoom - tall + "px"; left.scrollTop = at; // measuring lets the browser pull a list at its end down
  }
  /** The tool's current choice for the right side of the bar, or null. key changes whenever what it shows changes. */
  function toolChoice(st: EditorState): ToolChoice | null {
    const t = st.tool, thumb = (e: ThumbEntry, props?: Partial<ObjectProps>) => { const cv = h("canvas", { width: 40, height: 40, "aria-hidden": "true" }); Render2D.thumb(cv, e, st.map.settingId, props); return cv; };
    if (t === "brush" || t === "room") {
      if (st.terrainId === VOID_BRUSH) return { key: "void", label: "Floor", name: "Erase floor", icon: () => h("i", { class: "void" }) };
      const tr = TERRAIN_BY_ID[st.terrainId];
      return { key: "t:" + st.terrainId, label: "Floor", name: tr ? tr.name : st.terrainId, icon: () => { const i = h("i"); if (tr) i.style.background = tr.color; return i; } };
    }
    if (t === "wall") { const fence = st.wallType === "fence", wv = fence ? st.fenceVariant : st.wallType === "window" ? st.windowVariant || "" : "";
      return { key: "w:" + st.wallType + ":" + wv + ":" + st.map.settingId, label: "Wall", name: fence ? FENCES[wv] : wv ? WINDOW_LABELS[wv] : WALL_TYPES[st.wallType] || st.wallType,
        icon: () => (st.wallType === "erase" ? h("i", { class: "void" }) : thumb({ placement: "edge", edge: { type: fence ? "window" : st.wallType as EdgeType, variant: wv || null } })) }; }
    if (t === "door") { const e = CATALOG_BY_ID[st.doorTypeId]; return e ? { key: "d:" + e.typeId + ":" + st.map.settingId, label: "Door", name: e.name, icon: () => thumb(e) } : null; }
    if (t === "object" && st.objectMode !== "one") return dressChoice(st);
    if (t === "object") { const e = CATALOG_BY_ID[st.objectTypeId]; if (!e) return null; const variant = nextLook(e); return { key: "o:" + e.typeId + ":" + variant + ":" + st.placeRotation + ":" + st.map.settingId, label: "Object", name: lookName(e, variant) + (st.placeRotation ? ", " + st.placeRotation + "°" : ""), icon: () => thumb(e, { variant }) }; }
    if (t === "prefab") { const d = MyPrebuilts.find(st.prefabId); return d ? { key: "p:" + d.id + ":" + d.name, label: "Prebuilt", name: d.name, icon: () => { const s = h("span"); s.innerHTML = toolSvg("prefab"); return s.firstChild; } } : null; }
    if (t === "select") { // what a drag selects. With an area marked: its size, and Save as prebuilt
      const a = Editor.area.current(), marking = st.drag?.type === "mark", long = a && areaSize(a, st.map.gridFeetPerCell);
      return { key: "s:" + st.selectArea + ":" + long + ":" + marking, node: () => {
        const g = seg(SELECT_CHOICES.map(([v, label, title]) => [v, label, title]), st.selectArea, (v) => Editor.setSelectArea(v));
        g.setAttribute("aria-label", "A drag selects"); g.id = "mbSelect";
        [...(g.children as HTMLCollectionOf<HTMLElement>)].forEach((b) => b.setAttribute("aria-pressed", b.classList.contains("on") ? "true" : "false"));
        return h("span", { class: "mb-area" }, g, a ? h("b", { id: "mbSize", text: long }) : null,
          a && !marking ? h("button", { class: "btn", type: "button", id: "mbSaveArea", title: "Save this area as your own prebuilt, to stamp on any map", onclick: saveArea }, h("span", { class: "full", text: "Save as prebuilt…" }), h("span", { class: "short", text: "Save…" })) : null);
      } };
    }
    if (t === "erase") return { key: "e:" + st.eraseMode, node: () => { // no label word: the choices say it, and their tooltips say the rest
      const g = seg(ERASE_CHOICES.map(([v, , bar, narrow, title]) => [v, [h("span", { class: "full", text: bar }), h("span", { class: "short", text: narrow })], "A drag removes: " + title]), st.eraseMode, (v) => Editor.setOption("eraseMode", v));
      g.setAttribute("aria-label", "A drag removes"); g.id = "mbErase";
      return g;
    } };
    return null;
  }
  /** The theme or the kind on the bar, and Another arrangement when there is something to replace and the panel, which has it too, is not showing. */
  function dressChoice(st: EditorState): ToolChoice {
    const room = st.objectMode === "dress", id = room ? st.dressThemeId : st.scatterKindId, t = (room ? DRESS_THEMES : SCATTER_KINDS).find((x) => x.id === id)!, again = room && !(panelOpen() && shownPanel() === "object") && Editor.dress.last();
    return { key: "x:" + id + ":" + again + ":" + st.map.settingId, node: () => {
      const small = h("canvas", { width: 40, height: 40, "aria-hidden": "true" }), src = picture(id, st.map.settingId), k = Math.max(40 / src.width, 40 / src.height);
      small.getContext("2d")!.drawImage(src, 20 - src.width * k / 2, 20 - src.height * k / 2, src.width * k, src.height * k);
      return h("span", { class: "mb-area mb-dress" }, h("span", { class: "lbl", text: room ? "Dress" : "Scatter" }), small, h("b", { text: t.name }),
        again ? h("button", { class: "btn", type: "button", id: "mbAgain", title: "Another arrangement in place of the last one (R)", onclick: () => Editor.dress.again() }, h("span", { class: "full", text: "Another arrangement" }), h("span", { class: "short", text: "Another" })) : null);
    } };
  }
  // The Walk bar's keys: each one is handled by the walker (05-raycaster.js onKey) or, for ?, by the capture listener in init().
  const WALK_KEYS: [string, string][] = [["WASD", "move"], ["E", "door or stairs"], ["Esc", "back to the map"], ["?", "more keys"]];
  const WALK_ICON = "M9.5 3.2a1.6 1.6 0 1 0 0-.1M8.6 5.4L6.8 9.6l3 2.2.8 3.2M6.8 9.6L4.6 12l-2.4.8M8.6 5.4L5 6.6 3.6 9M8.6 5.4l2.6 2.8 3 .6"; // as on the Walk button
  const MOUSE_MODES: [string, string, string, string][] = [
    ["drag", "Hold and drag", "Drag", "Hold and drag: hold the mouse button on the view and drag to look around. The pointer stays free, so the level button and the controls along the bottom are always one click away."],
    ["lock", "Mouse lock", "Lock", "Mouse lock: click the view and the mouse turns your head without a button. M frees the mouse again (you need it free to click this bar); Esc goes back to the map."],
  ];
  /** The mouse mode is a preference of this browser (gridwalk.fpMouse), not map data, so it is no undo step. */
  function setMouseMode(m: string) {
    const v = m === "lock" ? "lock" : "drag";
    store.set("fpMouse", v); Raycaster.setMouseMode(v);
    renderMapBar();
  }
  function renderWalkBar() {
    const key = "walk|" + fpMousePref();
    if (key === mapBarKey) return;
    mapBarKey = key;
    $("mapBar").setAttribute("aria-label", "Walk keys and mouse");
    // Show and Style stay in place in the top bar, so nothing there moves; #app.tools-away makes them invisible.
    $("mbTool").innerHTML = '<svg class="i" viewBox="0 0 16 16"><path d="' + WALK_ICON + '"/></svg>';
    $("mbTool").append(h("span", { text: "Walk" }));
    $("mbTool").title = "Walk: you walk the current level at eye height. Doors open and stairs take you to their level.";
    $("mbKeys").replaceChildren(...WALK_KEYS.map(keyChip));
    $("mbKeys").title = "WASD or the arrow keys move, Shift runs, the left and right arrows turn. E opens a door or takes the stairs. F walks through doors, G through walls. Esc or Tab goes back to the map. ? lists every key.";
    const lockIcon = () => { const s = h("span", { class: "lk", "aria-hidden": "true" }); s.innerHTML = '<svg class="i" viewBox="0 0 16 16"><rect x="3.5" y="7" width="9" height="7" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/></svg>'; return s; };
    const g = seg(MOUSE_MODES.map(([v, full, short, tip]) => [v, [v === "lock" ? lockIcon() : null, h("span", { class: "full", text: full }), h("span", { class: "short", text: short })], tip]), fpMousePref(), setMouseMode);
    g.id = "mbMouse"; g.setAttribute("aria-label", "Mouse");
    [...(g.children as HTMLCollectionOf<HTMLElement>)].forEach((b, n) => { b.dataset.mouse = MOUSE_MODES[n][0]; b.setAttribute("aria-pressed", b.classList.contains("on") ? "true" : "false"); });
    $("mbChoice").replaceChildren(h("span", { class: "lbl", text: "Mouse" }), g);
    $("mbChoice").title = "";
    fitMapKeys();
  }
  // The Bird's-eye bar's keys, as the viewer (the built Bird's-eye page, birdseye/) handles them: a drag orbits, a right-drag pans, the wheel zooms.
  const BIRD_KEYS: [string, string][] = [["Drag", "turn"], ["Right+drag", "pan"], ["Wheel", "zoom"]];
  const BIRD_ICON = "M8 2l6 3.5L8 9 2 5.5zM2 8.5L8 12l6-3.5M2 11.5L8 15l6-3.5"; // as on the Bird's-eye button
  const LEVEL_LAYOUTS: [string, string, string, string][] = [
    ["stacked", "Stacked", "Stack", "Stacked: the current level with the levels below it, as a cutaway. Pick the level with the level button on the view."],
    ["side", "Side by side", "Side", "Side by side: every level laid out in a row."],
  ];
  /** The level layout is a preference of this browser (gridwalk.levels3d), not map data, so it is no undo step. */
  function setLevels3d(v: string) {
    const layout = v === "side" ? "side" : "stacked";
    store.set("levels3d", layout); send3d({ type: "gridwalk:levels", layout });
    renderMapBar();
  }
  function renderBirdBar() {
    const st = S();
    // The levels list picks the 3D level, by id: the page holds the map as it was at Refresh, and the list may have moved on since.
    // Every new level on the map is the DM's choice (the list, + Add level, Duplicate, Undo), also one that the page does not have: it calls off a climb
    // there, so the map stays where the DM put it. The walker's own level does not go back, as settleArrival notes it first. "" is a pick of the level on screen.
    if (view3d!.levelId !== st.levelId) { view3d!.levelId = st.levelId; sendLevel(st.levelId); }
    const moved = levelIds().join() !== view3d!.ids.join(); // a level was added, deleted or moved since the page took its snapshot
    const renamed = !moved && levelNames() !== view3d!.names, stale = moved || renamed;
    const key = "bird|" + levels3dPref() + "|" + moved + "|" + renamed;
    if (key === mapBarKey) return;
    mapBarKey = key;
    $("mapBar").setAttribute("aria-label", "Bird's-eye keys and levels");
    // Show and Style stay in place, invisible (#app.tools-away).
    $("mbTool").innerHTML = '<svg class="i" viewBox="0 0 16 16"><path d="' + BIRD_ICON + '"/></svg>';
    $("mbTool").append(h("span", { text: "Bird's-eye" }));
    $("mbTool").title = "Bird's-eye: the whole map in 3D, as it was when the view opened. Refresh shows your latest edits.";
    $("mbKeys").replaceChildren(...BIRD_KEYS.map(keyChip));
    $("mbKeys").title = "Drag to turn the view, right-drag to pan, and the wheel (or a pinch) to zoom. To walk inside the 3D view, click it, then press Tab. Esc or the Map button goes back to the map.";
    const g = seg(LEVEL_LAYOUTS.map(([v, full, short, tip]) => [v, [h("span", { class: "full", text: full }), h("span", { class: "short", text: short })], tip]), levels3dPref(), setLevels3d);
    g.id = "mbLevels3d"; g.setAttribute("aria-label", "Levels");
    [...(g.children as HTMLCollectionOf<HTMLElement>)].forEach((b, n) => { b.dataset.levels = LEVEL_LAYOUTS[n][0]; b.setAttribute("aria-pressed", b.classList.contains("on") ? "true" : "false"); });
    const refresh = btn(stale ? "Refresh •" : "Refresh", open3d, null, moved ? "Refresh needed: the levels changed (added, deleted or moved) since this view was made, so it may show a different level than the list. Refresh shows your latest edits." : renamed ? "Refresh needed: a level has a new name since this view was made, and the picture still has the old one. Refresh shows your latest\u00a0edits." : "Refresh: show your latest edits in 3D. The view shows the map as it was when it opened, so edits show after Refresh (or a click on Bird's-eye).");
    refresh.classList.toggle("needs", stale); refresh.dataset.stale = stale ? "1" : "0";
    const tab = btn("New tab ↗", open3dTab, null, "Open the bird's-eye view in its own browser tab, for a second screen.");
    refresh.id = "btnRefresh3d"; tab.id = "btnTab3d";
    const fly = btn("Fly through", () => send3d({ type: "gridwalk:fly" }), null, "Fly over this level. Press again or use any key to stop.");
    fly.id = "btnFly3d"; fly.replaceChildren(h("span", { class: "full", text: "Fly through" }), h("span", { class: "short", text: "Fly" }));
    const photo = btn("Photo", () => send3d({ type: "gridwalk:photo" }), null, "Save a miniature photo of this level for your players.");
    photo.id = "btnPhoto3d";
    $("mbChoice").replaceChildren(h("span", { class: "lbl", text: "Levels" }), g, fly, photo, refresh, tab);
    $("mbChoice").title = "";
    fitMapKeys();
  }
  let mapBarKey = "";
  /** On a window too narrow for all of a tool's keys, hide whole [keys, what it does] pairs from the end rather than
      cutting one in half. The bar's tooltip still has the full sentence. Runs after each render and when the bar resizes.
      A passing message is fitted again here, because the bar's new controls or width change the gap it sits in. */
  function fitMapKeys() {
    const k = $("mbKeys"), pairs = [...(k.children as HTMLCollectionOf<HTMLElement>)];
    for (const p of pairs) p.hidden = false;
    for (let n = pairs.length - 1; n >= 0 && k.scrollWidth > k.clientWidth; n--) pairs[n].hidden = true;
    if (flash) fitFlash();
  }
  /** Runs with renderTopbar on every edit, so it only touches the page when what it shows changed. */
  function renderMapBar() {
    const st = S(), bar = $("mapBar"), walk = !!st.map && st.mode === "fp", bird = !!st.map && !walk && !!view3d, show = walk || bird || (!!st.map && st.mode === "2d");
    if (bar.hidden === show) bar.hidden = !show;
    if (!show || walk || bird) { if (menuEl === $("styleMenu")) closeMenu(); }
    if (walk) { renderWalkBar(); return; }
    if (bird) { renderBirdBar(); return; }
    if (!show) return;
    const choice = toolChoice(st), below = hasBelow();
    const key = [st.tool, choice ? choice.key : "", st.map.settingId, st.styleId, st.showGrid, st.showLight, st.showGhost, below, multiLevel()].join("|");
    if (key === mapBarKey) return;
    mapBarKey = key;
    bar.setAttribute("aria-label", "Tool and keys");
    const tool = TOOLS.find((t) => t.id === st.tool)!;
    $("mbTool").innerHTML = toolSvg(tool.id);
    $("mbTool").append(h("span", { text: tool.name }));
    const marks = tool.id === "select" && st.selectArea, dress = tool.id === "object" && st.objectMode !== "one" ? DRESS_HOW[st.objectMode] : null, hint = marks ? AREA_HINT : dress ? dress.hint : tool.hint;
    $("mbTool").title = tool.name + " (" + tool.key + "): " + hint;
    $("mbKeys").replaceChildren(...(marks ? AREA_KEYS : dress ? dress.keys : toolKeys(tool)).map(keyChip));
    $("mbKeys").title = hint;
    const byKey = $("mbChoice").querySelector(".seg button:focus-visible"), againKey = $("mbChoice").querySelector("#mbAgain:focus-visible"); // the row is built again: a choice made by key keeps the keyboard
    $("mbChoice").replaceChildren(...(!choice ? [] : choice.node ? [choice.node()]
      : [h("span", { class: "lbl", text: choice.label }), choice.icon ? choice.icon() : null, h("b", { text: choice.name })].filter(Boolean) as Node[]));
    if (byKey) $("mbChoice").querySelector<HTMLElement>(".seg button.on")?.focus(); else if (againKey) $("mbChoice").querySelector<HTMLElement>("#mbAgain")?.focus();
    $("mbChoice").title = choice && !choice.node ? choice.label + ": " + choice.name : "";
    paintShowAndStyle();
    fitMapKeys(); // last, once the choice, Show and Style have their widths
    if (menuEl === $("styleMenu")) fillStyleMenu();
  }

  /* Show and Style on the map bar (D1). The style's picture is drawn by the real renderer in the map's setting, once per
     setting, and kept: the button's canvas is a copy of it. */
  const styleThumbs: StyleThumbs = { setting: null, byStyle: {} };
  function styleThumb(id: string) {
    const setting = getSetting(S().map.settingId);
    if (styleThumbs.setting !== setting.settingId) { styleThumbs.setting = setting.settingId; styleThumbs.byStyle = {}; }
    if (!styleThumbs.byStyle[id]) { const cv = h("canvas", { width: 160, height: 80 }); settingPreview(cv, setting, id); styleThumbs.byStyle[id] = cv; }
    return styleThumbs.byStyle[id];
  }
  /** Builds the Show buttons (Below only on a map with two or more levels) whenever their number changes, then only moves their marks; paints the Style button's picture and name. */
  function paintShowAndStyle() {
    const st = S(), box = $("mbShow"), below = hasBelow();
    const opts = SHOW_OPTS.filter((o) => o.key !== "showGhost" || multiLevel());
    if (box.children.length !== opts.length) box.replaceChildren(...opts.map((o) => {
      const b = h("button", { type: "button", class: "mb-tog", "data-show": o.key, onclick: () => toggleShow(o.key) }, h("span", { text: o.name }));
      b.insertAdjacentHTML("afterbegin", '<svg class="i" viewBox="0 0 16 16"><path d="' + o.icon + '"/></svg>');
      return b;
    }));
    for (const b of box.children as HTMLCollectionOf<HTMLElement>) {
      const o = SHOW_OPTS.find((q) => q.key === b.dataset.show)!, off = o.key === "showGhost" && !below, on = !!st[o.key] && !off;
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false");
      if (off) b.setAttribute("aria-disabled", "true"); else b.removeAttribute("aria-disabled");
      b.title = off ? o.name + " (" + o.k + "): nothing to show. There is no level below this one. Add a level below it to see that level here as a faint ghost."
        : o.name + " (" + o.k + "): " + o.tip + (on ? " On." : " Off.") + " It does not change the map itself.";
    }
    const button = $("btnStyle"), cv = button.querySelector("canvas")!, src = styleThumb(st.styleId), c = cv.getContext("2d")!;
    c.clearRect(0, 0, cv.width, cv.height); c.drawImage(src, 0, 0, cv.width, cv.height);
    const name = (Render2D.STYLES[st.styleId] || {}).name || st.styleId;
    button.querySelector(".nm")!.textContent = name;
    button.title = "Style: " + name + ". " + (STYLE_INFO[st.styleId] || "") + " Click to choose another. It does not change the map itself.";
  }
  /** The Style list under the bar's Style button: each style drawn in this map's setting, with when to pick it. A pick closes it. */
  /** Fills the Style list. It refills while open (G, L or H redraw the bar), so the row that had focus gets it back. */
  function fillStyleMenu() {
    const st = S(), setting = getSetting(st.map.settingId), menu = $("styleMenu");
    const had = menu.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.style : null;
    menu.replaceChildren(...Object.keys(Render2D.STYLES).map((id) => styleRow(id, setting, id === st.styleId, (v: string) => { closeMenu(); setStyle(v); $("btnStyle").focus(); })));
    if (had) { const row = menu.querySelector<HTMLElement>('[data-style="' + had + '"]'); if (row) row.focus({ preventScroll: true }); }
  }
  function toggleShow(key: "showGrid" | "showLight" | "showGhost") {
    if (key === "showGhost" && (!multiLevel() || !hasBelow())) return;
    Editor.setOption(key, !S()[key]);
  }
  /** The map style is a preference of this browser (gridwalk.style), not map data, so it is no undo step. */
  function setStyle(id: string) {
    if (!Render2D.STYLES[id]) return;
    Editor.setOption("styleId", id); store.set("style", id);
  }

  /* Drop-down menus under top bar buttons. One is open at a time; a click outside, Esc, a resize or any dialog closes it. */
  let menuEl: HTMLDivElement | null = null, menuAnchor: HTMLElement | null = null, menuOpener: HTMLElement | null = null; // menuOpener: the button that opened it, which gets focus back on Esc
  function closeMenu() {
    if (!menuEl) return false;
    const at = document.activeElement;
    if (at && menuEl.contains(at)) fromMenu = { item: at, button: menuOpener };
    menuEl.hidden = true; menuAnchor!.setAttribute("aria-expanded", "false");
    menuEl = null; menuAnchor = null;
    return true;
  }
  /** Open the menu under its button, or close it when it is already open. alignRight lines its right edge up with the button's. */
  function toggleMenu(menu: HTMLDivElement, anchor: HTMLElement, fill?: () => void, alignRight?: boolean) {
    if (menuEl === menu) { closeMenu(); return; }
    closeMenu();
    const opener = document.activeElement as HTMLElement | null;
    if (fill) fill();
    menu.hidden = false;
    const r = anchor.getBoundingClientRect(), w = menu.offsetWidth;
    menu.style.left = Math.max(8, Math.min(alignRight ? r.right - w : r.left, window.innerWidth - w - 8)) + "px";
    menu.style.top = (r.bottom + 6) + "px";
    anchor.setAttribute("aria-expanded", "true");
    hoverCard.hide(true);
    menuEl = menu; menuAnchor = anchor; menuOpener = opener && opener.tagName === "BUTTON" ? opener : anchor;
    // Focus goes into the menu, so its keys reach it (menuKeys) instead of the editor's shortcuts or the walker.
    const first = menu.querySelector<HTMLElement>(".setting-card.on") || menu.querySelector<HTMLElement>("button:not([disabled]):not([hidden])");
    if (first) first.focus({ preventScroll: true });
  }
  /** Keys while focus is inside an open menu: arrows move between its items, Home and End jump to the ends. Tab, Enter and
      Space keep their native meaning, except that Tab past the last item (or Shift+Tab before the first) wraps around:
      leaving the menu would drop focus on the page, where the next Tab starts Walk. Returns true when it used the key. */
  const MENU_KEYS = new Set(["Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "Enter", " ", "Delete", "Backspace"]);
  function menuKeys(ev: KeyboardEvent) {
    const k = ev.key, items = [...menuEl!.querySelectorAll<HTMLElement>("button:not([disabled]):not([hidden]):not([aria-disabled=\"true\"])")], i = items.indexOf(document.activeElement as HTMLElement);
    if (k === "Tab" && items.length && (ev.shiftKey ? i === 0 : i === items.length - 1)) { items[ev.shiftKey ? items.length - 1 : 0].focus({ preventScroll: true }); return true; }
    if (!items.length || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"].includes(k)) return false;
    let j = i < 0 ? 0 : i;
    if (k === "Home") j = 0;
    else if (k === "End") j = items.length - 1;
    else if (menuEl === $("settingMenu") && i >= 0 && (k === "ArrowUp" || k === "ArrowDown")) {
      // the setting cards sit in a grid: go to the nearest card in the next row up or down
      const r = items[i].getBoundingClientRect(), cx = r.left + r.width / 2, down = k === "ArrowDown";
      let best = -1, bestD = Infinity;
      items.forEach((c, n) => {
        const q = c.getBoundingClientRect(), dy = down ? q.top - r.bottom : r.top - q.bottom;
        if (dy < -1) return;
        const d = Math.round(dy / 8) * 100000 + Math.abs(q.left + q.width / 2 - cx);
        if (d < bestD) { bestD = d; best = n; }
      });
      if (best >= 0) j = best;
    } else if (k === "ArrowUp" || k === "ArrowLeft") j = Math.max(0, i - 1);
    else j = Math.min(items.length - 1, i + 1);
    items[j].focus({ preventScroll: true });
    items[j].scrollIntoView({ block: "nearest" });
    return true;
  }
  function fillMapMenu() {
    const map = S().map, n = map.levels.length;
    $("mapMenuCap").replaceChildren(h("b", { text: map.name || "Untitled map" }), " · " + n + (n === 1 ? " level" : " levels"));
    $("mapMenuSetting").textContent = settingName(map);
  }
  function openRename() {
    const input = h("input", { id: "rename-map", type: "text", value: S().map.name || "", placeholder: "Untitled map", autocomplete: "off", "data-autofocus": true });
    const done = () => { closeModal(); Editor.setProp(null, "name", input.value.trim() || "Untitled map"); };
    openModal([
      h("h1", { text: "Rename map" }),
      h("p", { text: "Saving uses the name as the file name. Undo (Ctrl+Z) brings the old name back." }),
      // A form, so Enter renames by the browser's own submit. While walking, key events stop before they reach the field.
      h("form", { class: "name-row", onsubmit: (ev) => { ev.preventDefault(); done(); } }, h("label", { class: "wide", for: "rename-map" }, "Map name", input)),
      h("div", { class: "foot" }, btn("Cancel", closeModal), h("button", { class: "btn primary", type: "button", id: "rename-map-ok", text: "Rename", onclick: done })),
    ]);
    input.select();
  }

  /* ---------------- tools: the rail, the quick tools on the map, and the panel ---------------- */
  // The rail holds one item per drawing tool; Select, Measure and Erase sit on the map (docs/plans/2026-12-11-rail-layout.md).
  const DRAW_TOOLS: ToolId[] = ["brush", "room", "wall", "door", "object", "prefab"], QUICK_TOOLS: ToolId[] = ["select", "measure", "erase"];
  const RAIL_LABEL: Partial<Record<ToolId, string>> = { object: "Objects", prefab: "Prebuilts" };
  const PANEL_ITEMS: Record<SidePanel, [string, string, string]> = {
    levels: ["Levels", "M8 2l6 3.3L8 8.6 2 5.3zM2 8.3l6 3.3 6-3.3M2 11.3l6 3.3 6-3.3", "Levels: switch, add, rename, move, duplicate or delete levels, and set each one's elevation and size"],
    setting: ["Setting", "M1.5 13.5l4.5-7 3 4.2 2-2.7 3.5 5.5zM11 5.2a1.6 1.6 0 1 0 0-.1", "Setting for the whole map, every level. Click to change it; nothing you drew is lost."],
    map: ["Map", "M2 4l4-2 4 2 4-2v10l-4 2-4-2-4 2zM6 2v10M10 4v10", "Map: its name, its grid and the starter layout"],
  };
  // What the panel shows: a drawing tool's id, "levels" or "map". Picking Select, Measure or Erase leaves it as it was.
  // lastTool: the tool when the panel last followed it. The editor announces "tool" for options, undo and settings too, not only a new tool.
  let panel: PanelKey = "brush", railKey = "", lastTool: ToolId | null = null;
  const panelOpen = () => !$("app").classList.contains("hide-left");
  const awayView = () => S().mode === "fp" || !!view3d;
  /** The panel on screen. In Walk and Bird's-eye a drawing tool's choices cannot be used, so its panel shows Levels instead;
      panel itself keeps the tool, so going back to the Map view brings the tool's panel back. */
  const shownPanel = () => (awayView() && DRAW_TOOLS.includes(panel as ToolId) ? "levels" : panel);
  /** Opens or closes the panel. Whether it is open is a preference of this browser (gridwalk.panel), not map data. */
  function setPanelOpen(open: boolean, keep?: boolean) {
    if (panelOpen() === open) return;
    $("app").classList.toggle("hide-left", !open);
    if (!keep) store.set("panel", open ? "open" : "closed");
    Editor.resize(); renderRail(); renderQuick();
  }
  function openPanel(key: PanelKey) { panel = key; setPanelOpen(true); renderPanel(); }
  function renderPanel() { renderToolOptions(); renderCatalog(); renderProps(); renderRail(); }
  const railIcon = (d: string) => '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" stroke-linecap="round"><path d="' + d + '"/></svg>';
  /** The hover card for a tool (#76): the rail's drawing tools, and Select, Measure and Erase on the map's top left. It holds the name and key, the hint, and each modifier key, all read from TOOLS so
      the bar along the bottom and the card never disagree. It shows 400 ms after the pointer rests on a tool, at once while another
      card is open, and at once for keyboard focus (:focus-visible). It needs the panel open: the card sits inside the panel, never over the map. With the panel closed the tools keep the browser tooltip (renderRail, renderQuick).
      The rail is rebuilt on every tool change, so tools are tracked by id. A dismissed card stays shut for that tool (latch) until the
      pointer or the focus leaves it, so the button the rebuild puts under a resting pointer does not bring the card back. */
  const hoverCard = (() => {
    const DELAY = 400;
    let el: HTMLDivElement | null = null, timer: ReturnType<typeof setTimeout> | 0 = 0, shown: ToolId | null = null, hoverId: ToolId | null = null, focusId: ToolId | null = null, latchP: ToolId | null = null, latchK: ToolId | null = null, pressed = false, muted = false;
    const idOf = (t: Element | null) => { const b = t && t.closest ? t.closest<HTMLElement>("#rail .ri[data-tool], #quickTools button[data-tool]") : null; return b ? (b.dataset.tool as ToolId) : null; };
    const btnOf = (id: ToolId) => document.querySelector<HTMLElement>('#rail .ri[data-tool="' + id + '"], #quickTools button[data-tool="' + id + '"]');
    const untie = () => { for (const b of document.querySelectorAll('[aria-describedby="hcard"]')) b.removeAttribute("aria-describedby"); };
    const mayShow = () => panelOpen() && !menuEl && !modalOpen() && !pressed && !Editor.state.drag && !document.hidden;
    function hide(latch?: boolean) {
      clearTimeout(timer); timer = 0;
      if (latch) { latchP = hoverId; latchK = focusId; }
      if (!el || shown === null) { shown = null; return; }
      el.hidden = true; shown = null;
      untie();
    }
    function show(id: ToolId) {
      const t = TOOLS.find((x) => x.id === id), btn = btnOf(id), left = $("left").getBoundingClientRect();
      if (!t || !btn || !mayShow() || left.width < 100) return;
      if (!el) { el = h("div", { id: "hcard", role: "tooltip", hidden: true }); document.body.append(el); }
      el.replaceChildren(
        h("div", { class: "hc-head" }, h("span", { class: "hc-icon", innerHTML: railIcon(TOOL_ICONS[id]) }), h("b", { text: t.name }), h("kbd", { text: t.key })),
        h("p", { text: t.hint }),
        h("ul", {}, toolKeys(t).map(([keys, what]) => h("li", {}, h("span", { class: "k" }, keyCaps(keys, () => h("span", { class: "hc-plus", text: "+" }))), h("span", { text: what })))));
      el.hidden = false;
      untie();
      btn.setAttribute("aria-describedby", "hcard");
      // Inside the panel, on the side nearest the tool; kept above the line along the bottom. The arrow stays on the tool.
      // A very narrow window cuts the panel off, so the width is what shows of it. A floating panel can cover the map's tools: then no arrow.
      const r = btn.getBoundingClientRect(), bottom = $("status").getBoundingClientRect().top, seen = Math.min(left.right, window.innerWidth) - left.left, w = Math.min(258, seen - 16);
      const quick = QUICK_TOOLS.includes(id);
      el.classList.toggle("from-right", quick); el.classList.toggle("no-arrow", quick && r.left < left.right - 1);
      el.style.width = w + "px"; el.style.left = (left.left + (quick ? seen - 8 - w : 8)) + "px";
      const ch = el.offsetHeight, top = Math.max(left.top + 4, Math.min(r.top - 6, bottom - ch - 4));
      el.style.top = top + "px";
      el.style.setProperty("--arrow", Math.max(10, Math.min(ch - 20, r.top + r.height / 2 - top - 5)) + "px");
      shown = id;
    }
    function over(ev: PointerEvent) {
      if (ev.pointerType !== "mouse" && ev.pointerType !== "pen") return;
      pressed = ev.buttons !== 0;
      const id = idOf(ev.target as Element | null);
      if (id === null) { // the gap between two tools keeps an open card; any other rail item closes it
        if ((ev.target as Element).closest && (ev.target as Element).closest("#rail .ri, #rail .rail-sep")) hide(); else if (shown === null) clearTimeout(timer);
        return;
      }
      hoverId = id;
      if (id !== latchP) latchP = null; else return;
      if (shown === id) return;
      clearTimeout(timer);
      if (shown !== null) { show(id); return; }
      if (pressed) return;
      timer = setTimeout(() => { if (hoverId === id && id !== latchP) show(id); }, DELAY);
    }
    function init() {
      const rail = $("rail"), doc = document, boxes = [rail, $("quickTools")];
      for (const box of boxes) {
        box.addEventListener("pointerover", over);
        // Moving in the gap between two tools has left the tool, so a dismissed card may show there again. pointerover cannot tell:
        // a rebuilt rail reports itself under a resting pointer, and WebKit then reports nothing for the gap.
        box.addEventListener("pointermove", (ev) => { if (idOf(ev.target as Element) === null) { hoverId = null; latchP = null; } });
        box.addEventListener("pointerleave", () => { hoverId = null; latchP = null; hide(); });
      }
      doc.addEventListener("pointerdown", () => { pressed = true; hide(true); }, true);
      doc.addEventListener("pointerup", () => { pressed = false; }, true);
      doc.addEventListener("pointercancel", () => { pressed = false; }, true);
      doc.addEventListener("keydown", (ev) => { if (ev.key === "Escape") hide(true); }, true);
      // Focus on a tool that is scrolled out of the rail scrolls it into view: that card follows its button.
      doc.addEventListener("scroll", (ev) => { if (ev.target === rail && focusId !== null && shown === focusId) show(focusId); else hide(true); }, true);
      window.addEventListener("blur", () => { hide(true); pressed = false; });
      for (const box of boxes) {
        box.addEventListener("focusin", (ev) => {
          const id = idOf(ev.target as Element | null);
          if (id !== focusId) latchK = null;
          focusId = id;
          if (id === null) { hide(); return; }
          if (muted || id === latchK || !(ev.target as Element).matches(":focus-visible")) return;
          clearTimeout(timer); show(id);
        });
        box.addEventListener("focusout", () => { focusId = null; latchK = null; hide(); });
      }
    }
    /** The rail has been rebuilt: the card's tool may be gone, so close it, and keep it shut for the tool under the pointer or focus. */
    const rebuilt = (restore: () => void) => { hide(true); const k = focusId; muted = true; try { restore(); } finally { muted = false; } latchK = focusId === null ? null : k === focusId ? k : null; };
    return { init, hide, rebuilt };
  })();
  /** The rail. The tool in use is filled in brass; the item whose panel is open has a grey fill. It runs on every edit, so it only rebuilds when that changes. */
  function renderRail() {
    const st = S(), open = panelOpen(), n = st.map ? st.map.levels.length : 1, shown = shownPanel(), key = [st.tool, shown, open, st.levelIndex, n].join("|");
    if (key === railKey) return;
    railKey = key;
    renderMapBar(); // it holds what the panel does not show
    const item = (attrs: HAttrs, icon: string, label: string, corner?: HTMLElement | null) => { const b = h("button", Object.assign({ type: "button", class: "ri" }, attrs)); b.innerHTML = railIcon(icon); b.append(h("span", { text: label })); if (corner) b.append(corner); return b; };
    const kids: HTMLElement[] = [];
    for (const id of DRAW_TOOLS) {
      const t = TOOLS.find((x) => x.id === id)!, on = st.tool === id, isOpen = !on && open && shown === id;
      kids.push(item(Object.assign({ "data-tool": id, class: "ri" + (on ? " on" : isOpen ? " open" : ""), "aria-pressed": on ? "true" : "false" }, open ? {} : { title: (RAIL_LABEL[id] || t.name) + " (" + t.key + "): " + t.hint }), TOOL_ICONS[id], RAIL_LABEL[id] || t.name, h("kbd", { text: t.key })));
      if (id === "door") kids.push(h("div", { class: "rail-sep", "aria-hidden": "true" }));
    }
    kids.push(h("div", { class: "rail-sep", "aria-hidden": "true" }));
    for (const p of ["levels", "setting", "map"] as SidePanel[]) {
      const [label, icon, tip] = PANEL_ITEMS[p], isOpen = p !== "setting" && open && shown === p;
      const corner = p === "levels" ? h("span", { class: "badge", text: (st.levelIndex + 1) + "/" + n }) : null;
      kids.push(item({ "data-panel": p, id: "rail-" + p, class: "ri" + (isOpen ? " open" : ""), "aria-expanded": p === "setting" ? "false" : isOpen ? "true" : "false", title: p === "levels" ? tip + ". The map shows level " + (st.levelIndex + 1) + " of " + n + "." : tip }, icon, label, corner));
      if (p === "levels") kids.push(h("div", { class: "rail-sep", "aria-hidden": "true" }));
    }
    // A rebuild would drop the keyboard onto the page: give it back to the item that had it (Enter on a rail item re-runs this).
    const had = $("rail").contains(document.activeElement) && document.activeElement!.matches(".ri") ? (document.activeElement as HTMLElement) : null;
    const was = had && (had.dataset.tool ? '[data-tool="' + had.dataset.tool + '"]' : '[data-panel="' + had.dataset.panel + '"]');
    hoverCard.rebuilt(() => {
      $("rail").replaceChildren(...kids);
      if (was) { const again = $("rail").querySelector<HTMLElement>(was); if (again) again.focus({ preventScroll: true }); }
    });
  }
  /** A drawing tool's rail item: it picks the tool and opens its panel. On the tool already in use with its panel open, it closes the panel. */
  function railTool(id: ToolId) {
    const away = awayView();
    if (!away && S().tool === id && panel === id && panelOpen()) { setPanelOpen(false); return; }
    panel = id;
    if (S().tool !== id || away) pickTool(id);
    setPanelOpen(true); renderPanel();
  }
  function railPanel(p: SidePanel) {
    if (p === "setting") { openSettingPicker(); return; }
    if (shownPanel() === p && panelOpen()) setPanelOpen(false); else openPanel(p);
  }
  /** Select, Measure and Erase on the map's top left. */
  function renderQuick() {
    const st = S(), box = $("quickTools");
    if (!box.firstChild) box.replaceChildren(...QUICK_TOOLS.map((id) => {
      const t = TOOLS.find((x) => x.id === id)!, b = h("button", { type: "button", "data-tool": id, onclick: () => pickTool(id) });
      b.innerHTML = toolSvg(id); b.append(h("span", { text: t.name }), h("kbd", { text: t.key }));
      return b;
    }));
    for (const b of box.children as HTMLCollectionOf<HTMLElement>) {
      const t = TOOLS.find((x) => x.id === b.dataset.tool)!, on = st.tool === t.id;
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false");
      if (panelOpen()) b.removeAttribute("title"); else b.title = t.name + " (" + t.key + "): " + t.hint; // the hover card stands in for it, as on the rail
    }
  }
  /** The tools draw on the Map view, so in Walk or Bird's-eye a tool first goes back to the map, then picks the tool. */
  function pickTool(id: ToolId) {
    if (DRAW_TOOLS.includes(id)) panel = id; // a key or a click for a drawing tool shows its panel, even when it is already in use
    if (view3d) close3d();
    if (S().mode === "fp") Raycaster.exit();
    Editor.setTool(id);
  }
  /** Walk and Bird's-eye dim the tools, hide their choices and the library, and show a note. renderTopbar runs this on every view change. */
  function renderLeftView() {
    const away = awayView();
    if ($("app").classList.contains("tools-away") !== away) { $("app").classList.toggle("tools-away", away); if (S().map) renderProps(); } // a tool's panel shows Levels while away
    if ($("app").classList.contains("birdseye") !== !!view3d) $("app").classList.toggle("birdseye", !!view3d); // marks Bird's-eye on the page; tools-away does the hiding and dimming
  }
  function seg<V>(options: [V, unknown, string][], current: V, onPick: (v: V) => void) {
    return h("div", { class: "seg", role: "group" }, options.map(([value, label, title]) => h("button", { type: "button", class: value === current ? "on" : "", title, onclick: () => onPick(value) }, label)));
  }
  /** What to do with each tool, one line in plain words, at the top of the tool's own section. The line along the bottom
      repeats the keys, but a new DM looks at the panel they just clicked, not at the bottom edge. */
  const TOOL_HOW: Record<ToolId, string> = {
    select: "Click something on the map to select it. Its properties show at the top of this panel.",
    measure: "Drag on the map to read a distance, or Shift+drag for a radius. The line stays until you press Esc, so you can show it to the table.",
    erase: "Choose what a drag removes, then click one thing or drag over an area on the map.",
    brush: "Pick a size and a floor, then drag on the map to paint.",
    room: "Pick a floor, then drag a rectangle on the map. The room gets walls all around.",
    wall: "Pick a wall type, then click the line between two squares, or drag along a grid line on the\u00a0map.",
    door: "Pick a door, then click the line between two squares on the\u00a0map.",
    object: "Pick an object from the list below, then click the map to place it. A small turn arrow appears by the object you just placed. Click it to turn the object a quarter turn, or Shift+click to turn it the\u00a0other\u00a0way.",
    prefab: "Pick a prebuilt from the list below, then click the map to stamp it.",
  };
  /** The panel's tool sections. Select, Measure or Erase in use gets its own section at the top (#nowSection), with Erase's
      choices; the drawing tool the panel shows gets the section under it (#optSection). A choice made there while a quick
      tool is in use also picks the panel's tool, so a floor or a door is never chosen for a tool that is not in use. */
  function renderToolOptions() {
    const st = S(), quick = QUICK_TOOLS.includes(st.tool);
    $("nowSection").hidden = !quick;
    if (quick) {
      const q = TOOLS.find((t) => t.id === st.tool)!;
      $("nowTitle").innerHTML = toolSvg(q.id);
      $("nowTitle").append(h("span", { text: q.name }), h("small", { text: "in use" }));
      $("nowHow").textContent = st.tool === "select" && st.selectArea ? "Drag on the map to mark an area. Then drag it to a new place, turn it, copy it, or save it as your own\u00a0prebuilt." : TOOL_HOW[q.id] || q.hint;
      const now: HTMLElement[] = [];
      if (st.tool === "erase") {
        now.push(h("div", { class: "opt-row" }, h("span", { class: "opt-label", text: "A drag removes" })));
        const choices = seg(ERASE_CHOICES.map(([v, label, , , title]) => [v, label, title]), st.eraseMode, (v) => Editor.setOption("eraseMode", v));
        choices.classList.add("two");
        now.push(choices);
      }
      $("nowOptions").replaceChildren(...now);
    }
    const pt = DRAW_TOOLS.includes(panel as ToolId) ? (panel as ToolId) : null;
    $("optSection").hidden = !pt;
    if (!pt) { renderStatus(); return; }
    const box = $("toolOptions"), setting = getSetting(st.map.settingId), kids: HTMLElement[] = [];
    const tool = TOOLS.find((t) => t.id === pt)!;
    const use = (fn: () => void) => () => { if (S().tool !== pt) Editor.setTool(pt); fn(); };
    const choose = <K extends keyof EditorState>(k: K, v: EditorState[K]) => use(() => Editor.setOption(k, v))();
    $("optTitle").innerHTML = toolSvg(tool.id);
    $("optTitle").append(h("span", { text: RAIL_LABEL[tool.id] || tool.name }));
    const mode = pt === "object" ? st.objectMode : "one", kept = box.querySelector<HTMLElement>("[data-keep]:focus-visible")?.dataset.keep; // the panel is built again: a choice made by key keeps the keyboard
    $("optHow").textContent = mode === "one" ? TOOL_HOW[tool.id] || tool.hint : DRESS_HOW[mode].how;
    if (pt === "brush") {
      // A square brush, one to three cells a side. The feet follow the map's cell size, which is 5 ft unless a loaded file says otherwise.
      const ft = st.map.gridFeetPerCell || GRID_FEET;
      kids.push(h("div", { class: "opt-row", id: "brushSizeRow" }, h("span", { class: "opt-label", text: "Brush size" }),
        seg([1, 2, 3].map((n) => [n, n * ft + " ft", "A " + n * ft + " ft square: " + (n === 1 ? "one square" : n + " by " + n + " squares") + ". [ and ] change it"]), st.brushSize, (v) => choose("brushSize", v))));
    }
    if (pt === "brush" || pt === "room") {
      kids.push(h("span", { class: "opt-label above", text: "Floor" }));
      const ordered = [...setting.floorPalette.map((id) => TERRAIN_BY_ID[id]).filter(Boolean), ...TERRAINS.filter((t) => !setting.floorPalette.includes(t.terrainId))];
      const sw = (id: string, name: string, color: string | null, title: string) => {
        const b = h("button", { type: "button", class: "swatch" + (st.terrainId === id ? " on" : ""), title, onclick: () => choose("terrainId", id) }, h("i", { class: id === VOID_BRUSH ? "void" : "" }), h("span", { text: name }));
        if (color) (b.firstChild as HTMLElement).style.background = color;
        return b;
      };
      kids.push(h("div", { class: "swatches" }, pt === "brush" ? sw(VOID_BRUSH, "Erase", null, "Erase floor. The Erase tool (X) set to Floor only does the same over an area") : null, ordered.map((t) => sw(t.terrainId, t.name, t.color, t.name + (t.difficult ? " (difficult terrain)" : "")))));
    } else if (pt === "wall") {
      // A row of three cards and a row of two. The edge pictures are drawn by the same code as the door cards and the library's.
      kids.push(h("div", { class: "cat-grid edge-cards", role: "group", "aria-label": "Wall type" }, (Object.keys(WALL_TYPES) as WallType[]).map((v) => {
        let pic: HTMLSpanElement | HTMLCanvasElement;
        if (v === "erase") { pic = h("span", { class: "card-ico", "aria-hidden": "true" }); pic.innerHTML = toolSvg("erase"); }
        else { pic = h("canvas", { width: 156, height: 156, "aria-hidden": "true" }); Render2D.thumb(pic as HTMLCanvasElement, { placement: "edge", edge: v === "fence" ? { type: "window", variant: "fence" } : { type: v } }, st.map.settingId); }
        const b = h("button", { type: "button", class: "cat-item" + (st.wallType === v ? " on" : ""), "data-wall": v, "aria-pressed": st.wallType === v ? "true" : "false", title: WALL_HINTS[v], onclick: () => choose("wallType", v) }, pic, h("span", { text: WALL_TYPES[v] }));
        return b;
      })));
      kids.push(h("p", { class: "tool-note", id: "wallHint", text: WALL_HINTS[st.wallType] || "" }));
      if (st.wallType === "window" || st.wallType === "fence") { // the kind of window ("Plain window" first) or fence; it is stored in the edge's variant
        const fence = st.wallType === "fence", names = fence ? FENCE_CARDS : WINDOW_LABELS;
        kids.push(h("div", { class: "cat-grid edge-cards", role: "group", "aria-label": fence ? "Fence type" : "Window type" }, Object.keys(names).map((v) => {
          const pic = h("canvas", { width: 156, height: 156, "aria-hidden": "true" }); Render2D.thumb(pic, { placement: "edge", edge: { type: "window", variant: v || null } }, st.map.settingId);
          const on = (fence ? st.fenceVariant : st.windowVariant || "") === v;
          return h("button", { type: "button", class: "cat-item" + (on ? " on" : ""), [fence ? "data-fence" : "data-window"]: v, "aria-pressed": on ? "true" : "false", "aria-label": fence ? FENCES[v] : null, title: (fence ? FENCE_NOTES : WINDOW_NOTES)[v], onclick: () => (fence ? choose("fenceVariant", v) : choose("windowVariant", v || null)) }, pic, h("span", { text: names[v] }));
        })));
      }
    } else if (pt === "door") {
      kids.push(h("div", { class: "cat-grid edge-cards", role: "group", "aria-label": "Door" }, CATALOG.filter((e) => e.placement === "edge").map((e) => {
        // not the library's cached canvas: a canvas sits in one place, and the library would lose its door pictures
        const b = catalogItem(e, st.map.settingId, false);
        b.classList.toggle("on", st.doorTypeId === e.typeId); b.setAttribute("aria-pressed", st.doorTypeId === e.typeId ? "true" : "false");
        b.title = (e.typeId === "door_gate" ? "A low gate. In an iron railing it is an iron one. " : e.name + ". ") + "Click the line between two squares on the map to place it" + (e.edge!.state === "closed" ? "; click a door to open or close it." : "."); // a locked door, a secret door and an archway stay as they are
        return b;
      })));
    } else if (pt === "object") {
      const e = CATALOG_BY_ID[st.objectTypeId], kit: DressPanelKit = { h, seg, set: choose, setMode: (m) => use(() => Editor.setObjectMode(m))(), again: use(() => Editor.dress.again()), canAgain: Editor.dress.last() };
      kids.push(objectModes(kit, st));
      if (mode !== "one") kids.push(...dressPanel(kit, st)); else
      kids.push(h("div", { class: "opt-row" }, h("span", { class: "opt-label", text: (e ? lookName(e, nextLook(e)) : "Nothing") + ", " + st.placeRotation + "°" }), h("button", { class: "btn small", type: "button", onclick: use(() => Editor.rotate()), text: "Rotate (R)" })));
    } else if (pt === "prefab") {
      const pf = MyPrebuilts.find(st.prefabId, st.prefabRot, "stone");
      kids.push(h("div", { class: "opt-row" }, h("span", { class: "opt-label", text: (pf ? pf.name + ", " + sizeText(pf) : "Nothing") }), h("button", { class: "btn small", type: "button", onclick: use(() => Editor.rotate()), text: "Turn (R)" })));
      if (pf?.piece) kids.push(h("div", { class: "btn-row", id: "myPrebuiltActs" }, h("button", { class: "btn small", type: "button", text: "Rename…", onclick: () => openRenamePrebuilt(prebuiltsKit, pf.id) }), h("button", { class: "btn small", type: "button", text: "Save file", title: "Save this prebuilt as a .prebuilts.json file, to keep or to share", onclick: () => { void savePrebuiltsFile(prebuiltsKit, pf.id); } }), h("button", { class: "btn small danger", type: "button", text: "Remove…", onclick: () => askRemovePrebuilt(prebuiltsKit, pf.id) })));
    }
    // The keys show in the line along the bottom (renderMapBar); the line above says the one thing to do first.
    // The Objects and Prebuilts lists are the library below (renderCatalog).
    box.replaceChildren(...kids.filter(Boolean));
    if (kept) box.querySelector<HTMLElement>('[data-keep="' + kept + '"]')?.focus({ preventScroll: true });
    renderStatus();
  }

  /* ---------------- the library: it follows the tool ----------------
     The Object tool shows every object, the Prebuilt tool every prebuilt; the other tools show their choices above instead. */
  const libKind = () => (panel === "object" ? (S().objectMode === "one" ? "objects" : null) : panel === "prefab" ? "prefabs" : null);
  let lastLibKind: string | null = null;
  // An object's picture depends only on the object and the setting, so the three groups reuse them while you search or collapse.
  const thumbs: { settingId: string | null; byType: Map<string, HTMLCanvasElement> } = { settingId: null, byType: new Map() };
  function catalogItem(e: CatalogEntry, settingId: string, reuse: boolean) {
    if (thumbs.settingId !== settingId) { thumbs.settingId = settingId; for (const id of [...thumbs.byType.keys()]) if (!(CATALOG_BY_ID[id] && CATALOG_BY_ID[id].creature)) thumbs.byType.delete(id); } // a creature's token reads no setting colour, so its picture stays
    let cv = reuse ? thumbs.byType.get(e.typeId) : null;
    if (!cv) { cv = h("canvas", { width: 156, height: 156 }); Render2D.thumb(cv, e, settingId); if (reuse) thumbs.byType.set(e.typeId, cv); }
    const b = h("button", { type: "button", class: "cat-item", title: e.name + " (" + e.footprint.join(" x ") + (e.blocksMovement ? ", blocks movement" : "") + (e.light ? ", gives light" : "") + ")" + (e.hint ? ". " + e.hint : "") + (e.placement === "edge" ? ". Picks the Door tool" : ""), onclick: () => Editor.pickCatalog(e.typeId) }, h("i", { class: "pic" }, cv), h("span", { text: e.name }));
    b.dataset.typeId = e.typeId;
    return b;
  }
  /** The DM's own prebuilts are measured in squares, as in the Area panel and the window that saves them. */
  const sizeText = (pf: AnyPrebuilt) => (pf.w * pf.h === 1 ? "1 square" : pf.w + " x " + pf.h + " squares");
  function prefabItem(def: { id: string; name: string; w: number; h: number }, map: GridMap) {
    const pf = MyPrebuilts.find(def.id, 0, getSetting(map.settingId).defaultTerrain)!, lv = MyPrebuilts.levelOf(pf), px = Math.max(pf.piece ? 3 : 10, Math.min(30, Math.floor(260 / Math.max(lv.width, lv.height * 1.1))));
    const img = Render2D.renderToCanvas({ settingId: map.settingId, gridFeetPerCell: GRID_FEET, levels: [lv] }, lv, px, { styleId: "tactical", labels: false, showLight: false, showGrid: false });
    const b = h("button", { type: "button", class: "cat-item pre", title: def.name + " (" + sizeText(pf) + "). Click, then click the map to stamp it.", onclick: () => Editor.pickPrefab(def.id) }, img, h("span", { text: def.name }), h("small", { text: def.w + " x " + def.h }));
    b.dataset.prefabId = def.id;
    return b;
  }
  const prebuiltsKit: PrebuiltsKit = { h, openModal, closeModal, confirmBox, toast, openTextDump, whyNoFile: (reason) => IO.whyNoFile(reason), changed: () => shelfChanged(),
    showMine: () => { libOpen.add(MINE); store.set("libOpen", [...libOpen]); },
    picture(pf: AnyPrebuilt, w: number, d: number) {
      const st = S(), lv = MyPrebuilts.levelOf(pf), m = Render2D.STYLES[st.styleId]?.sketch ? 2 : 0; // Parchment draws a margin of a square
      return Render2D.renderToCanvas({ settingId: st.map.settingId, gridFeetPerCell: GRID_FEET, levels: [lv] }, lv, clamp(Math.floor(Math.min(w / (lv.width + m), d / (lv.height + m))), 2, 64), { styleId: st.styleId, labels: false, showLight: false });
    } };
  const MINE = "pre:mine";
  /** Save the marked area as a prebuilt: the name and the group are asked for in a window. */
  function saveArea() {
    const got = Editor.area.toSave();
    if (got) openSavePrebuilt(prebuiltsKit, got, prebuiltsKit.showMine);
  }
  /** The library changed, here or in another tab. The chosen prebuilt may be gone. */
  function shelfChanged() {
    const st = S();
    if (st.map && !MyPrebuilts.find(st.prefabId)) { st.prefabRot = 0; Editor.setOption("prefabId", Library.PREFABS[0].id); }
    if (st.map) { renderToolOptions(); renderMapBar(); renderCatalog(); }
  }
  /** A fold builds the list again, so a press of Enter or Space (detail 0) gives the keyboard to the new heading. A mouse click leaves it to the map. */
  function refold(ev: MouseEvent, heading: string) {
    renderCatalog();
    if (ev.detail === 0) $("catalog").querySelector<HTMLElement>(heading)?.focus();
  }
  /** A group heading that folds its group away. The folded groups are kept in this browser (gridwalk.collapsed). While searching, every group is open. */
  function libHead(id: string, title: string, count: string, open: boolean, group?: string, mark?: string) {
    const b = h("button", { type: "button", class: "cat-head" + (open ? " open" : ""), "aria-expanded": open ? "true" : "false", onclick: (ev) => { if (collapsed.has(id)) collapsed.delete(id); else collapsed.add(id); store.set("collapsed", [...collapsed]); refold(ev, '.cat-head[data-group="' + group + '"]'); } }, groupMark(mark), h("span", { text: title }), h("small", { text: count }));
    if (group) b.dataset.group = group;
    return b;
  }
  // A small drawn shape before a group's name (#82). It uses the rail's icon drawing (railIcon), follows the heading's text colour,
  // and is hidden from screen readers: the name beside it says the same thing. It is an <i>, not a span, so code that reads a heading's name from its span still finds the name. The kinds inside a group get none.
  const GROUP_MARKS: Record<string, string> = {
    picks: "M8 2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.2 4.4 13.1l.7-4L2.2 6.3l4-.6z",
    rest: "M2.5 2.5h4.5v4.5H2.5zM9 2.5h4.5v4.5H9zM2.5 9h4.5v4.5H2.5zM9 9h4.5v4.5H9z",
    other: "M2 8h9M8 4.5L11.5 8 8 11.5M14 3v10",
    Rooms: "M3 3h10v10H3zM3 8.5h2.5",
    Dungeon: "M3 14V7a5 5 0 0110 0v7M6 14v-4a2 2 0 014 0v4",
    Buildings: "M2 8l6-5 6 5M4 7v6.5h8V7M7 13.5V10h2v3.5",
    Outdoors: "M2 13.5L8 3l6 10.5zM8 13.5V9.5",
    Nature: "M3 13C3 7 7 3 13 3c0 6-4 10-10 10zM3 13l6-6",
  };
  const groupMark = (key: string | null | undefined) => (GROUP_MARKS[key as string] ? h("i", { class: "grp-mark", "aria-hidden": "true", innerHTML: railIcon(GROUP_MARKS[key as string]) }) : null);
  /** One kind as a folding row (H2): its name and its count, with a drawn shape before it when it is a group (mark). Searching opens every row. */
  function subRow(id: string, name: string, count: string, open: boolean, mark: string | null, ids: string[]) {
    const b = h("button", { type: "button", class: "sub-head" + (open ? " open" : ""), "data-sub": id, "aria-expanded": open ? "true" : "false",
      title: (open ? "Fold " : "Open ") + name, onclick: (ev) => { if (libOpen.has(id)) libOpen.delete(id); else libOpen.add(id); store.set("libOpen", [...libOpen]); refold(ev, '.sub-head[data-sub="' + id + '"]'); } },
      groupMark(mark), h("b", { text: name }), h("small", { text: count }));
    b.dataset.ids = ids.join(" ");
    return b;
  }
  /** A name as the search compares it: in lower case and without apostrophes, so "wizards tower" and a curly apostrophe find it too. */
  const plain = (s: string) => s.toLowerCase().replace(/['‘’]/g, "");
  // A prebuilt is made for a setting when one of its pieces belongs to that setting alone, as the Sluice wheel does to Sewers.
  /** The name of the one setting a piece is made for, as the search compares it and led by a space; nothing for a piece of several settings. */
  const homeOf = (e: CatalogEntry) => (e.settings.length === 1 && e.settings[0] !== "*" ? " " + plain(SETTING_BY_ID[e.settings[0]].name) : "");
  const madeFor = new Map<string, string>(); // prebuilt id -> those settings' names as the search compares them, each led by a space
  function settingNamesOf(id: string) {
    let names = madeFor.get(id);
    if (names === undefined) {
      madeFor.set(id, (names = [...new Set(Library.get(id)!.objects.map((o) => homeOf(CATALOG_BY_ID[o.typeId])))].join("")));
    }
    return names;
  }
  /** Objects in CATEGORIES order, each kind a folding row; kinds the list does not hold are left out. */
  function byKind(items: CatalogEntry[], settingId: string, gid: string, q: string) {
    const out: HTMLElement[] = [], known = new Set(CATEGORIES.map((c) => c.id));
    for (const cat of (CATEGORIES as { id: string | null; name: string }[]).concat([{ id: null, name: "Other" }])) {
      const some = items.filter((e) => (cat.id ? e.category === cat.id : !known.has(e.category)));
      if (!some.length) continue;
      const id = gid + ":" + (cat.id || "other"), open = !!q || libOpen.has(id);
      out.push(subRow(id, cat.name, String(some.length), open, null, some.map((e) => e.typeId)));
      if (open) out.push(h("div", { class: "cat-grid", "data-sub": id }, some.map((e) => catalogItem(e, settingId, true))));
    }
    return out;
  }
  /** Open all: every group and every kind in this list. Close all: every kind folds back to one row; the groups stay open. */
  function libOpenAll(open: boolean) {
    const subs = [...$("catalog").querySelectorAll<HTMLElement>(".sub-head")].map((b) => b.dataset.sub!);
    if (open) { subs.forEach((id) => libOpen.add(id)); [...collapsed].filter((id) => id.startsWith("lib:") || id === "recent").forEach((id) => collapsed.delete(id)); }
    else subs.forEach((id) => libOpen.delete(id));
    if (open) { // a folded group hides its kinds, so open the groups first and then their kinds
      store.set("collapsed", [...collapsed]); renderCatalog();
      [...$("catalog").querySelectorAll<HTMLElement>(".sub-head")].forEach((b) => libOpen.add(b.dataset.sub!));
    }
    store.set("libOpen", [...libOpen]); store.set("collapsed", [...collapsed]); renderCatalog();
  }
  function renderCatalog(force?: boolean) {
    const st = S(), kind = libKind();
    $("catalogSection").hidden = !kind;
    if (!kind) return;
    if (kind !== lastLibKind) { lastLibKind = kind; $("catalogSearch").value = ""; force = true; }
    const typed = $("catalogSearch").value.trim(), q = plain(typed);
    const key = [kind, st.map.settingId, typed, st.recent.join(","), [...collapsed].join(","), [...libOpen].join(","), kind === "prefabs" ? MyPrebuilts.version() : 0].join("|");
    $("catalogSection").querySelector<HTMLElement>(".lib-all")!.hidden = !!q;
    if (!force && key === catalogKey) { highlightCatalog(); return; }
    catalogKey = key;
    $("catalogTitle").textContent = kind === "prefabs" ? "Prebuilts" : "Objects";
    $("catalogSearch").placeholder = "Find " + (kind === "prefabs" ? "a prebuilt" : "an object");
    $("catalogSearch").setAttribute("aria-label", $("catalogSearch").placeholder);
    const kids: HTMLElement[] = [];
    if (kind === "prefabs") {
      // By name or group, or by the start of a word in a setting it is made for or among its search words.
      const found = Library.PREFABS.filter((d) => !q || plain(d.name).includes(q) || d.group.toLowerCase().includes(q) || settingNamesOf(d.id).includes(" " + q) || (SEARCH_WORDS.rooms[d.id] || "").includes(" " + q));
      const mine = myPrebuiltGroups((name, group) => !q || plain(name).includes(q) || plain(group).includes(q)), own = mine.flatMap((g) => g.prebuilts), all = Library.PREFABS.length + MyPrebuilts.shelf().library.prebuilts.length;
      if (!q) kids.push(...shelfTrouble(prebuiltsKit));
      if (own.length) {
        const open = !!q || libOpen.has(MINE);
        kids.push(subRow(MINE, "My prebuilts", String(own.length), open, "picks", own.map((p) => p.id)));
        if (open && !q) kids.push(...prebuiltFiles(prebuiltsKit));
        if (open) for (const g of mine) {
          if (g.group) kids.push(h("h3", { text: g.group }));
          kids.push(h("div", { class: "cat-grid pre", "data-sub": MINE }, g.prebuilts.map((p) => prefabItem(p, st.map))));
        }
      }
      for (const gname of Library.GROUPS) {
        const items = found.filter((d) => d.group === gname), id = "pre:" + gname, open = !!q || libOpen.has(id);
        if (!items.length) continue;
        kids.push(subRow(id, gname, String(items.length), open, gname, items.map((d) => d.id)));
        if (open) kids.push(h("div", { class: "cat-grid pre", "data-sub": id }, items.map((d) => prefabItem(d, st.map))));
      }
      if (!q && !own.length) kids.push(...prebuiltFiles(prebuiltsKit)); // with none of his own yet, the DM still finds the way in
      if (!found.length && !own.length) kids.push(h("p", { class: "hint", text: 'No prebuilt matches "' + typed + '".' }));
      $("catalogCount").textContent = q ? found.length + own.length + " of " + all : String(all);
    } else {
      // Three groups that together hold every object once: the setting's picks (its objectPalette), the rest of what catalogFor
      // offers this setting, and the objects catalogFor would leave out here. Every object can be placed in every setting.
      const setting = getSetting(st.map.settingId), match = (e: CatalogEntry) => !q || plain(e.name).includes(q) || e.category.includes(q) || homeOf(e).includes(" " + q) || plain(e.hint || "").includes(q) || (SEARCH_WORDS.pieces[e.typeId] || "").includes(" " + q);
      const picks = setting.objectPalette.map((id) => CATALOG_BY_ID[id]).filter(Boolean), pickIds = new Set(picks.map((e) => e.typeId));
      const offered = new Set(catalogFor(setting.settingId).map((e) => e.typeId));
      const groups: [string, string, CatalogEntry[], boolean][] = [
        ["picks", "Picks for " + setting.name, picks, false],
        ["rest", "Everything else", CATALOG.filter((e) => offered.has(e.typeId) && !pickIds.has(e.typeId)), true],
        ["other", "Usually in other settings", CATALOG.filter((e) => !offered.has(e.typeId) && !pickIds.has(e.typeId)), true],
      ];
      if (!q && st.recent.length) {
        const open = !collapsed.has("recent"), recent = st.recent.map((id) => CATALOG_BY_ID[id]).filter(Boolean);
        kids.push(libHead("recent", "Recent", String(recent.length), open, "recent"));
        if (open) kids.push(h("div", { class: "cat-grid", "data-group": "recent" }, recent.map((e) => catalogItem(e, setting.settingId, false))));
      }
      let n = 0;
      for (const [gid, title, items, kinds] of groups) {
        const found = items.filter(match), id = "lib:" + gid, open = !!q || !collapsed.has(id);
        n += found.length;
        if (q && !found.length) continue;
        kids.push(libHead(id, title, q ? found.length + " of " + items.length : String(items.length), open, gid, gid));
        if (open) kids.push(h("div", { class: "lib-group", "data-group": gid }, kinds ? byKind(found, setting.settingId, gid, q) : h("div", { class: "cat-grid" }, found.map((e) => catalogItem(e, setting.settingId, true)))));
      }
      if (!n) kids.push(h("p", { class: "hint", text: 'No object matches "' + typed + '".' }));
      $("catalogCount").textContent = q ? n + " of " + CATALOG.length : String(CATALOG.length);
    }
    $("catalog").replaceChildren(...kids);
    highlightCatalog();
    $("catalogSection").dataset.kind = kind;
  }
  function highlightCatalog() {
    const st = S(), active = panel === "object" ? st.objectTypeId : null;
    for (const b of $("catalog").querySelectorAll<HTMLElement>(".cat-item")) b.classList.toggle("on", b.dataset.prefabId ? panel === "prefab" && b.dataset.prefabId === st.prefabId : b.dataset.typeId === active);
    // A folded row that holds the chosen object or prebuilt is outlined, so the choice can be found again.
    const chosen = panel === "prefab" ? st.prefabId : active;
    for (const b of $("catalog").querySelectorAll<HTMLElement>(".sub-head:not(.open)")) b.classList.toggle("has-on", !!chosen && b.dataset.ids!.split(" ").includes(chosen));
    renderLooks();
  }

  /* ---------------- properties panel ---------------- */
  function row(label: string, control: Node, id?: string) { return h("div", { class: "field" }, id ? h("label", { for: id, text: label }) : h("span", { class: "flabel", text: label }), control); }
  function bind(input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, get: () => unknown, prop?: "checked") { binders.push(() => { if (input.tagName === "SELECT" || document.activeElement !== input) { const v = get(); (input as unknown as Record<string, unknown>)[prop || "value"] = prop === "checked" ? !!v : (v == null ? "" : v); } }); }
  function fText(id: string, label: string, get: () => string | undefined, set: (v: string) => void, placeholder?: string) {
    const input = h("input", { id, type: "text", value: get() || "", autocomplete: "off", placeholder });
    input.addEventListener("change", () => set(input.value));
    bind(input, get); return row(label, input, id);
  }
  /** The panel's field that was typed in and has not told the map yet: a field does that when it is left. */
  let typedIn: HTMLInputElement | HTMLTextAreaElement | null = null;
  /** Another map has replaced the one that was typed for, for example a dropped file. The text went with the old map (IO, textNow), so the field is left without telling the new one. */
  let silent = false;
  function leaveTyping() { typedIn = null; silent = true; focusMap(); silent = false; }
  function noteTyping(ev: Event) {
    const t = ev.target as HTMLElement;
    if (silent && ev.type === "change") { ev.stopPropagation(); return; }
    if (ev.type === "change") { if (t === typedIn) typedIn = null; } // the file picker reports a change too, while a field still waits
    else if (t.closest("#props, #mapProps, #levelProps") && (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && (t as HTMLInputElement).type !== "checkbox"))) typedIn = t as HTMLInputElement;
  }
  /** Whether the editor may speak for a field that was not left. Not for a level's width or height: a 4 on the way to 40 would cut the level. Not for an emptied
      field: a new text may be on its way, and until then the old one is worth keeping. */
  const speaksFor = (el: NonNullable<typeof typedIn>) => !!el.value.trim() && !/^prop-level-[wh]$/.test(el.id);
  /** That field, while the keyboard is in it. */
  function typing() { const el = typedIn; return el && document.activeElement === el && speaksFor(el) ? el : null; }
  function tell(el: NonNullable<typeof typedIn>) { el.dispatchEvent(new window.Event("change")); typedIn = el; }
  /** A press on the map may select something else, and the panel is then drawn again. Firefox and Safari drop the field without a word when that happens, so it
      tells the map here, once the press is over. A field that went away before the press stays silent: the map may show another level by now. */
  function pressDropped(ev: Event) {
    const el = typedIn;
    if (!el || el.isConnected) return;
    typedIn = null;
    if (ev.type === "pointerup" && ev.target === $("cv") && speaksFor(el)) el.dispatchEvent(new window.Event("change"));
  }
  function numInput(id: string, get: () => number | null | undefined, set: (v: number) => void, o?: { min?: number; max?: number; step?: number; placeholder?: string; nullable?: boolean }) {
    o = o || {};
    const v0 = get(), input = h("input", { id, type: "number", value: v0 == null ? "" : v0, min: o.min, max: o.max, step: o.step || 1, placeholder: o.placeholder });
    input.addEventListener("change", () => {
      // set(null!) is reached only by a field made with nullable (Trap DC), whose setter takes null; the setter type here says number so the other callers need no check.
      // @ts-expect-error get() is a number (or null), and the field takes the text of it: the browser turns it into digits
      if (input.value === "") { if (o.nullable) set(null!); else input.value = get(); return; }
      let v = Number(input.value);
      // @ts-expect-error the same: get() is a number, and the field takes its digits
      if (!Number.isFinite(v)) { input.value = get(); return; }
      v = Math.round(v); if (o.min != null) v = Math.max(o.min, v); if (o.max != null) v = Math.min(o.max, v);
      set(v);
    });
    bind(input, get); return input;
  }
  const fNum = (id: string, label: string, get: () => number | null | undefined, set: (v: number) => void, o?: Parameters<typeof numInput>[3]) => row(label, numInput(id, get, set, o), id);
  function fPair(label: string, a: HTMLElement, b: HTMLElement) { return h("div", { class: "field" }, h("span", { class: "flabel", text: label }), h("div", { class: "pair" }, h("label", { for: a.id }, a.dataset.tag, a), h("label", { for: b.id }, b.dataset.tag, b))); }
  function fCheck(id: string, label: string, get: () => unknown, set: (v: boolean) => void) { const input = h("input", { id, type: "checkbox", checked: !!get() }); input.addEventListener("change", () => set(input.checked)); bind(input, get, "checked"); return row(label, h("div", {}, input), id); }
  function fSelect(id: string, label: string, options: [unknown, string][], get: () => string | null | undefined, set: (v: string) => void) {
    const input = h("select", { id }, options.map(([v, t]) => h("option", { value: v, text: t })));
    input.value = get() as string; input.addEventListener("change", () => set(input.value));
    bind(input, get); return row(label, input, id);
  }
  function fArea(id: string, label: string, get: () => string | undefined, set: (v: string) => void) { const input = h("textarea", { id, value: get() || "" }); input.addEventListener("change", () => set(input.value)); bind(input, get); return row(label, input, id); }
  function fOut(label: string, get: () => string, id?: string) { const out = h("output", { id, text: get() }); binders.push(() => { out.textContent = get(); }); return row(label, out); }
  const tagged = (input: HTMLInputElement, tag: string) => { input.dataset.tag = tag; return input; };
  const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const btn = (text: string, onclick?: ((ev: MouseEvent) => void) | null, cls?: string | null, title?: string) => h("button", { class: "btn" + (cls ? " " + cls : ""), type: "button", onclick, text, title });

  /** A seed for a new map, when the DM types none: eight letters and digits, without the pairs that look alike. A link for players holds a floor plan, and a
      short seed can be found by making maps until one fits that plan. A seed that a person types is used as typed. */
  const SEED_LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
  const randomSeed = () => Array.from({ length: 8 }, () => SEED_LETTERS[Math.floor(Math.random() * SEED_LETTERS.length)]).join("");

  /** The catalog entry of the first of these objects when they all choose from the same colours or materials, such as a table and a round table; else undefined. */
  function sameKind(ids: string[]): CatalogEntry | undefined {
    const L = Editor.level(), sets = ids.map((id) => variantsOf(findObject(L, id)?.typeId ?? ""));
    return sets[0] && sets.every((s) => s === sets[0]) ? CATALOG_BY_ID[findObject(L, ids[0])!.typeId] : undefined;
  }
  /** The cards for the selected objects. The selection is read anew each time, because the panel is not built again for the same number of the same kind. */
  function variantField(e: CatalogEntry | undefined) {
    // null for a value of a later version too: it is drawn as the default, but no card is marked, so a click on the default is a choice and not a slip that erases it
    const chosen = () => { const all = new Set(Editor.selIds().map((id) => { const o = findObject(Editor.level(), id); return o ? variantOf(o)?.id ?? (o.props.variant === undefined ? "" : null) : ""; })); return all.size === 1 ? [...all][0] : null; };
    const [els, mark] = variantCards(e, chosen, (v) => Editor.setVariant(Editor.selIds(), v));
    binders.push(mark);
    return els.length ? h("div", { style: "margin-bottom:10px" }, els) : null;
  }
  function selectionKey() {
    const st = S(), s = st.selection, L = Editor.level();
    if (!s) return "none";
    return selKey(st, s, L) + "|" + mapKey(st, L);
  }
  const mapKey = (st: EditorState, L: Level) => "map:" + st.map.id + ":" + L.id + ":" + st.map.levels.length + ":" + st.levelIndex + ":" + st.map.settingId + ":" + L.width + "x" + L.height;
  function selKey(st: EditorState, s: Selection | null, L: Level) {
    if (!s) return "map:" + st.map.id + ":" + L.id + ":" + st.map.levels.length + ":" + st.levelIndex + ":" + st.map.settingId + ":" + L.width + "x" + L.height;
    if (s.kind === "object") {
      if (s.ids.length > 1) return "objects:" + s.ids.length + ":" + sameKind(s.ids)?.typeId;
      const o = findObject(L, s.ids[0]);
      return "object:" + s.ids[0] + ":" + (o ? o.typeId + ":" + o.props.linkedObjectId + ":" + linkLevelChoice + ":" + st.map.levels.length : "");
    }
    if (s.kind === "edge") { const e = getEdge(L, s.x, s.y, s.side); return "edge:" + edgeKey(s.x, s.y, s.side) + ":" + (e ? isFence(e) ? "fence" : e.type : ""); }
    if (s.kind === "area") return "area:" + [s.x0, s.y0, s.x1, s.y1, st.drag?.type === "mark", History.sizes().undo, History.sizes().redo].join();
    return "cell:" + s.x + "," + s.y + ":" + (getCell(L, s.x, s.y) ? 1 : 0);
  }
  /** Link controls for a connector: pick the other level, then a connector there (or make a new one). */
  function linkControls(o: MapObject) {
    const st = S(), L = Editor.level(), others = st.map.levels.filter((x) => x !== L);
    if (!others.length) return [h("p", { class: "hint", text: "Add a second level to link this " + CATALOG_BY_ID[o.typeId].name.toLowerCase() + "." }), h("div", { class: "btn-row" }, btn("Add a level", () => Editor.addLevel()))];
    const linkedLoc = o.props.linkedObjectId ? locateObject(st.map, o.props.linkedObjectId) : null;
    const target = linkedLoc ? linkedLoc.level : others.find((x) => x.id === linkLevelChoice) || levelBelow(st.map, L) || others[0];
    const lvSel = h("select", { id: "prop-link-level" }, others.map((x) => h("option", { value: x.id, text: x.name })));
    lvSel.value = target.id; lvSel.addEventListener("change", () => { linkLevelChoice = lvSel.value; if (linkedLoc) Editor.unlinkObject(o.id); renderProps(true); });
    const want = COUNTERPART[o.typeId] || o.typeId;
    const cands = target.objects.filter(isConnector).sort((a, b) => (a.typeId === want ? 0 : 1) - (b.typeId === want ? 0 : 1));
    const obSel = h("select", { id: "prop-link-object" },
      h("option", { value: "", text: "Not linked" }),
      cands.map((c) => h("option", { value: c.id, text: CATALOG_BY_ID[c.typeId].name + " at " + c.x + ", " + c.y + (c.props.linkedObjectId && c.props.linkedObjectId !== o.id ? " (relinks)" : "") })),
      h("option", { value: "+new", text: "+ New " + CATALOG_BY_ID[want].name.toLowerCase() + " at the same spot" }));
    obSel.value = linkedLoc ? linkedLoc.object.id : "";
    obSel.addEventListener("change", () => {
      if (obSel.value === "+new") { Editor.createCounterpart(o.id, target.id); toast("Linked both ways to a new " + CATALOG_BY_ID[want].name.toLowerCase() + " on " + target.name + "."); }
      else if (!obSel.value) Editor.unlinkObject(o.id); else { Editor.linkObjects(o.id, obSel.value); toast("Linked both ways."); }
    });
    return [row("To level", lvSel, "prop-link-level"), row("Connector", obSel, "prop-link-object"),
      linkedLoc ? h("div", { class: "btn-row" }, btn("Go to the other end", () => Editor.gotoObject(linkedLoc.object.id))) : h("p", { class: "hint", text: "Pick the other end. Travel works both ways once linked." })];
  }
  /** The selection's properties at the top of the panel (#props), and the Map or Levels panel's fields when that panel is open. */
  function renderProps(force?: boolean) {
    showGen(); // Undo and Redo of a generation
    const st0 = S(), shown = shownPanel(), key = selectionKey() + "|" + shown + "|" + (shown === "map" || shown === "levels" ? mapKey(st0, Editor.level()) : "");
    if (!force && key === propsKey) { binders.forEach((fn) => fn()); return; }
    propsKey = key; binders = [];
    const st = S(), s = st.selection, L = Editor.level(), map = st.map, feet = map.gridFeetPerCell;
    let body: HTMLElement | null = null;
    if (s && s.kind === "object" && s.ids.length > 1) {
      body = h("section", {}, h("h2", {}, "Selection"),
        h("div", { class: "prop-head" }, h("div", {}, h("strong", { text: s.ids.length + " objects" }), h("small", { text: "Drag to move them together. Ctrl+C copies, Ctrl+V pastes at the pointer." }))),
        variantField(sameKind(s.ids)),
        h("div", { class: "btn-row" }, btn("Rotate (R)", () => Editor.rotate()), btn("Duplicate", () => Editor.duplicateSelection()), btn("Delete", () => Editor.deleteSelection(), "danger")));
    } else if (s && s.kind === "object") {
      const id = s.ids[0], get = () => findObject(Editor.level(), id) || ({} as MapObject), props = () => get().props || ({} as ObjectProps);
      const o = get(), e = CATALOG_BY_ID[o.typeId];
      const cv = h("canvas", { width: 144, height: 144 }), name = h("strong", { text: e ? "" : "Unknown: " + o.typeId });
      let shown: string | null = null;
      const look = () => { const v = variantOf(get())?.id ?? ""; if (e && v !== shown) { shown = v; name.textContent = lookName(e, v); Render2D.thumb(cv, e, map.settingId, { variant: v }); } }; // drawn again only when the choice changed
      look(); binders.push(look);
      const up = (fn: (o: MapObject) => void) => Editor.updateObject(id, fn);
      body = h("section", {},
        h("h2", {}, "Object"),
        h("div", { class: "prop-head" }, cv, h("div", {}, name, h("small", { text: e ? titleCase(e.category) + ", " + (e.footprint[0] * e.footprint[1] === 1 ? "1 square" : e.footprint.join(" x ") + " squares") : "Not in this build's catalog" }))),
        variantField(e),
        fText("prop-label", "Label", () => props().label, (v) => up((x) => { x.props.label = v.trim(); })),
        e && e.creature ? fOut("Players see", () => playersSee(get(), publicNumbers(Editor.level(), namedPref()).get(get())), "prop-players") : null, // on a Player copy that shows creatures
        fPair("Position", tagged(numInput("prop-x", () => get().x, (v) => up((x) => { x.x = v; }), { min: 0, max: L.width - 1 }), "X"), tagged(numInput("prop-y", () => get().y, (v) => up((x) => { x.y = v; }), { min: 0, max: L.height - 1 }), "Y")),
        fPair("Size", tagged(numInput("prop-w", () => get().w, (v) => up((x) => { x.w = v; }), { min: 1, max: 20 }), "W"), tagged(numInput("prop-h", () => get().h, (v) => up((x) => { x.h = v; }), { min: 1, max: 20 }), "H")),
        fSelect("prop-rotation", "Rotation", [[0, "0°"], [90, "90°"], [180, "180°"], [270, "270°"]], () => String(get().rotation || 0), (v) => Editor.turnObject(id, Number(v))),
        e && e.creature ? fSelect("prop-side", "Side", [["foe", "Foe"], ["ally", "Ally"], ["neutral", "Neutral"]], () => (props().side === "ally" || props().side === "neutral" ? props().side : "foe"),
          (v) => up((x) => { if (v === "foe") delete x.props.side; else x.props.side = v as "ally" | "neutral"; })) : null, // written only when it is not the default, so a map of foes saves no side keys
        e && e.creature ? null : fCheck("prop-locked", "Locked", () => props().locked, (v) => up((x) => { x.props.locked = v; })),
        e && e.creature ? null : fNum("prop-trapdc", "Trap DC", () => props().trapDC, (v) => up((x) => { x.props.trapDC = v; }), { min: 1, max: 40, nullable: true, placeholder: "none" }),
        fOut("Blocks", () => (e ? [e.blocksMovement ? "movement" : null, e.blocksSight ? "sight" : null].filter(Boolean).join(" + ") || "nothing" : "unknown")),
        e && e.connector ? [h("h3", { text: "Link to another level" }), linkControls(o)] : null,
        h("div", { class: "btn-row" }, btn("Rotate (R)", () => Editor.rotate()), btn("Duplicate", () => Editor.duplicateSelection()), btn("Delete", () => Editor.deleteSelection(), "danger")));
    } else if (s && s.kind === "edge") {
      const get = (): Partial<Edge> => getEdge(Editor.level(), s.x, s.y, s.side) || {}, up = (fn: (e: Edge) => void) => Editor.updateEdge(s.x, s.y, s.side, fn), isDoor = get().type === "door", fence = isFence(get() as Edge);
      const title = h("strong", { text: titleCase(get().type || "edge") });
      const name = () => { title.textContent = lowName(get() as Edge) || titleCase(get().type || "edge"); }; name(); binders.push(name); // the list keeps the keyboard when the kind changes, so only the name is written anew
      body = h("section", {},
        h("h2", {}, "Edge"),
        h("div", { class: "prop-head" }, h("div", {}, title, h("small", { text: (s.side === "n" ? "North" : "West") + " side of square " + s.x + ", " + s.y }))),
        fSelect("prop-edge-type", "Type", ["wall", "door", "window", "fence", "secret"].map((t) => [t, titleCase(t)]), () => (isFence(get() as Edge) ? "fence" : get().type), (v) => up((x) => { const kind = isFence(x) ? x.variant : null; x.variant = v === "fence" ? (isGate(x) && (fenceNear(Editor.level(), s.x, s.y, s.side) || (x.variant === "iron_gate" && "railing"))) || S().fenceVariant : v === "door" && kind ? gateFor(kind) : null; x.type = v === "fence" ? "window" : v as EdgeType; })), // a fence is saved as a kind of window
        isDoor ? fSelect("prop-edge-variant", "Door", DOOR_VARIANTS.map((t) => [t, GATES[t] || titleCase(t)]), () => get().variant, (v) => up((x) => { x.variant = v; })) : null,
        isDoor && get().variant !== "archway" ? fSelect("prop-edge-state", "State", DOOR_STATES.map((t) => [t, titleCase(t)]), () => get().state, (v) => up((x) => { x.state = v as DoorState; })) : null, // an archway has no door: it is always open
        fence ? fSelect("prop-edge-fence", "Fence", Object.keys(FENCES).map((v) => [v, FENCES[v]]), () => get().variant, (v) => up((x) => { x.variant = v; })) :
        get().type === "window" ? fSelect("prop-edge-window", "Window", Object.keys(WINDOW_LABELS).map((v) => [v, WINDOW_LABELS[v]]), () => get().variant || "", (v) => up((x) => { x.variant = v || null; })) : null,
        h("div", { class: "btn-row" }, btn("Delete", () => Editor.deleteSelection(), "danger")));
    } else if (s && s.kind === "cell") {
      const get = () => getCell(Editor.level(), s.x, s.y), up = (fn: (c: Cell) => void) => Editor.updateCell(s.x, s.y, fn), cell = get();
      body = h("section", {},
        h("h2", {}, "Square"),
        h("div", { class: "prop-head" }, h("div", {}, h("strong", { text: "Square " + s.x + ", " + s.y }), h("small", { text: s.x * feet + " ft east, " + s.y * feet + " ft south of the corner" }))),
        cell ? [
          fSelect("prop-terrain", "Terrain", TERRAINS.map((t) => [t.terrainId, t.name]), () => (get() || ({} as Partial<Cell>)).terrainId, (v) => up((c) => { const t = TERRAIN_BY_ID[v]; c.terrainId = v; c.passable = t.passable; c.difficult = t.difficult; })),
          fCheck("prop-passable", "Passable", () => (get() || ({} as Partial<Cell>)).passable, (v) => up((c) => { c.passable = v; })),
          fCheck("prop-difficult", "Difficult", () => (get() || ({} as Partial<Cell>)).difficult, (v) => up((c) => { c.difficult = v; })),
          fArea("prop-note", "DM note", () => (get() || ({} as Partial<Cell>)).note, (v) => up((c) => { c.note = v.trim(); })),
          h("div", { class: "btn-row" }, btn("Walk from here", () => goFirstPerson({ x: s.x, y: s.y }), "", "Start first person on this square"), btn("Erase floor", () => Editor.deleteSelection(), "danger")),
        ] : h("p", { class: "hint", text: "Empty square. Paint floor here with the Brush (B) or the Room tool (M)." }));
    }
    else if (s && s.kind === "area" && st.drag?.type !== "mark") {
      const onMap = (fn: () => void) => () => { if (view3d) close3d(); fn(); }; // Bird's-eye covers the map, and a whole room would change out of sight: go back first, as a tool does
      const n = L.objects.filter((o) => { const [w, d] = effSize(o); return o.x <= s.x1 && o.x + w > s.x0 && o.y <= s.y1 && o.y + d > s.y0; }).length;
      body = h("section", {},
        h("h2", {}, "Area"),
        h("div", { class: "prop-head" }, h("div", {}, h("strong", { text: areaSize(s, feet).split(", ")[0] }), h("small", { text: areaSize(s, feet).split(", ")[1] + ", " + n + (n === 1 ? " object" : " objects") + ". Drag it to move it. Ctrl+C copies, and Ctrl+V pastes at the\u00a0pointer." }))),
        h("div", { class: "btn-row" }, btn("Turn (R)", onMap(Editor.rotate)), btn("Duplicate", onMap(Editor.duplicateSelection)), btn("Delete", onMap(Editor.deleteSelection), "danger")),
        h("div", { class: "btn-row" }, btn("Save as prebuilt…", onMap(saveArea), "primary")));
    }
    $("selSection").hidden = !body;
    $("props").replaceChildren(...(body ? [body] : []));
    $("mapSection").hidden = shown !== "map"; $("levelsSection").hidden = shown !== "levels";
    $("mapProps").replaceChildren(); $("levelProps").replaceChildren();
    if (shown === "map" || shown === "levels") {
      const lid = L.id, lvl = () => Editor.level(), choices = Generators.levelChoices(map.settingId);
      // Open drop changes nothing on screen where a wall is drawn, so the panel says why.
      const edgesHint = h("p", { id: "prop-level-edges-hint", class: "hint", style: "margin:0 0 6px", text: "Walls that are already drawn\u00a0stay." });
      const showEdgesHint = () => { edgesHint.hidden = !lvl().lighting.openEdges; };
      showEdgesHint(); binders.push(showEdgesHint);
      const count = () => { let n = 0; for (const r of lvl().cells) for (const c of r) if (c) n++; return n; };
      const seedIn = h("input", { id: "gen-seed", type: "text", value: map.seed || "", placeholder: "any word or number", autocomplete: "off" });
      const lvIn = h("select", { id: "gen-levels" }, choices.map((n) => h("option", { value: n, text: n + (n === 1 ? " level" : " levels") })));
      if (choices.includes(map.levels.length)) lvIn.value = String(map.levels.length);
      const densIn = h("select", { id: "gen-density" }, [["sparse", "Sparse"], ["normal", "Normal"], ["busy", "Busy"]].map(([v, t]) => h("option", { value: v, text: t }))), hazIn = h("select", { id: "gen-hazards" }, [["none", "None"], ["normal", "Some"], ["many", "Many"]].map(([v, t]) => h("option", { value: v, text: t })));
      densIn.value = genPrefs.density; hazIn.value = genPrefs.hazards;
      densIn.onchange = () => { genPrefs.density = densIn.value as Density; }; hazIn.onchange = () => { genPrefs.hazards = hazIn.value as HazardLevel; };
      const doGen = () => { if (!Generators.hasGenerator(map.settingId)) { noStarter(map.settingId); return; } const seed = seedIn.value.trim() || randomSeed(), opts = { levels: Number(lvIn.value), width: lvl().width, height: lvl().height, density: densIn.value as Density, hazards: hazIn.value as HazardLevel }; if (Editor.generate(seed, opts)) { rememberGen(Object.assign({ settingId: S().map.settingId, seed }, opts)); IO.noteChange(); toast("Undo brings your map back. Generated a new layout for " + getSetting(S().map.settingId).name + ", seed “" + seed + "”."); } };
      if (shown === "map") $("mapProps").replaceChildren(h("div", {},
        h("h2", {}, "Map"),
        fText("prop-map-name", "Name", () => S().map.name, (v) => Editor.setProp(null, "name", v.trim() || "Untitled map")),
        fOut("Grid", () => S().map.gridFeetPerCell + " ft per square"),
        h("h3", { text: "Starter layout for " + getSetting(map.settingId).name }),
        row("Seed", seedIn, "gen-seed"), row("Levels", lvIn, "gen-levels"), row("Objects", densIn, "gen-density"), row("Hazards", hazIn, "gen-hazards"),
        h("div", { class: "btn-row" }, btn("Generate starter layout", doGen, "primary", "Replaces every level. The same seed and setting always give the same map."), btn("New seed", () => { seedIn.value = randomSeed(); doGen(); })),
        h("p", { class: "hint", style: "margin-top:12px", text: "Each level's name, elevation and size are in the Levels panel." })));
      else $("levelProps").replaceChildren(h("div", {},
        h("h3", { text: "Level " + (st.levelIndex + 1) + " of " + map.levels.length }),
        fText("prop-level-name", "Name", () => lvl().name, (v) => Editor.setProp(lid, "name", v.trim() || "Level")),
        fNum("prop-level-elev", "Elevation ft", () => lvl().elevation, (v) => Editor.setProp(lid, "elevation", v), { step: 5 }),
        fPair("Size\u00a0(squares)", tagged(numInput("prop-level-w", () => lvl().width, (v) => Editor.resizeLevel(v, lvl().height), { min: 1, max: MAX_SIZE }), "W"), tagged(numInput("prop-level-h", () => lvl().height, (v) => Editor.resizeLevel(lvl().width, v), { min: 1, max: MAX_SIZE }), "H")),
        fSelect("prop-level-sky", "Overhead", [["", "Setting default"], ["open", "Open sky"], ["closed", "Ceiling"]], () => (lvl().lighting.openSky == null ? "" : lvl().lighting.openSky ? "open" : "closed"), (v) => Editor.setProp(lid, "lighting.openSky", v === "" ? null : v === "open")),
        fSelect("prop-level-edges", "Floor edges", [["", "Walls"], ["open", "Open drop"]], () => (lvl().lighting.openEdges ? "open" : ""), (v) => Editor.setProp(lid, "lighting.openEdges", v === "open" ? true : null)),
        edgesHint,
        fOut("Contents", () => count() + " floor, " + lvl().edges.length + " edges, " + lvl().objects.length + " objects"), // no-break spaces keep each number with its noun when the line wraps
        h("div", { class: "btn-row" }, btn("Fill empty squares with " + TERRAIN_BY_ID[getSetting(map.settingId).defaultTerrain].name.toLowerCase(), () => Editor.fillEmptyCells()), btn("Walk this level", () => goFirstPerson(), null, "Walk this level at eye height. With the map focused, Tab does the same.")),
        map.levels.length > 1 ? h("p", { class: "hint", style: "margin-top:12px", text: "The faint blue shapes on empty squares are the level below. Below, in the top bar, turns them on and off." }) : null));
    }
  }

  /* ---------------- status readout and messages ---------------- */
  const OFF_MAP = "Move over the map to read a square";
  let offMap = true;
  function renderStatus() {
    const st = S();
    if (!st.map) return;
    const hv = st.hover, d = st.drag, feet = st.map.gridFeetPerCell;
    let text = OFF_MAP;
    if (d && (d.type === "rect" || (d.type === "erase" && d.moved))) { const w = Math.abs(d.x1 - d.x0) + 1, hh = Math.abs(d.y1 - d.y0) + 1; text = "Area " + w + " x " + hh + " squares (" + w * feet + " x " + hh * feet + " ft)"; }
    else if (d && d.type === "wall") text = (st.wallType === "fence" && !d.erase ? "Fence run " : "Wall run ") + d.edges.length * feet + " ft";
    else if (hv && hv.inside) { text = "Square " + hv.cx + ", " + hv.cy + " · " + hv.cx * feet + " ft, " + hv.cy * feet + " ft"; if (st.anchor) text += " · " + feetBetween(st.map, st.anchor.x, st.anchor.y, hv.cx, hv.cy) + " ft from last click"; }
    // Off the map the reading keeps the width it had, or the line would shift under a pointer that is on its way to a button there. It is never narrower than the hint (min-width).
    if ((text === OFF_MAP) !== offMap) { offMap = !offMap; $("stHover").style.minWidth = offMap ? $("stHover").offsetWidth + "px" : ""; }
    $("stHover").textContent = text;
    if (flash && flashHolds && !flashHolds()) flash = null;
    if (bannerHolds && !bannerHolds()) { bannerHolds = undefined; $("toasts").replaceChildren(); }
    $("stTool").textContent = flash || ""; $("stTool").title = flash || ""; $("stTool").classList.toggle("flash", !!flash);
    $("stZoom").textContent = Math.round(st.view.zoom) + " px/square";
    const hs = History.sizes();
    $("stSave").textContent = saveStatus.text + (hs.undo ? " · " + hs.undo + " undo" : ""); $("stSave").classList.toggle("warn", saveStatus.warn);
    if (flash) fitFlash();
  }
  /** A passing message floats in the gap between the tool's keys and the save state, so it never covers either.
      When the gap is too small to read (Bird's-eye's buttons on a narrow window), the message is hidden, which also keeps
      it from taking clicks. Only passing notes come here: errors and warnings get the banner in toast().
      The keys stand last wherever the choice can be clicked. With Dress a room and Scatter (.mb-dress) a message that needs more room takes their place, then goes without the
      words about R, and last takes the place of the save state too, which is a long text while the autosave is not working. The style sheet hides what data-over
      names, only while the message shows. */
  function fitFlash() {
    const m = $("stTool"), bar = $("mapBar"), line = $("status").getBoundingClientRect(), save = $("stSave").getBoundingClientRect(), clip = bar.getBoundingClientRect().right;
    const end = (kids: Element[]) => Math.max(line.left, ...kids.map((el) => el.getBoundingClientRect()).filter((r) => r.width).map((r) => r.right));
    /** Put a text between two places, and say whether it is whole there. */
    const put = (text: string, over: string, from: number, to: number) => {
      const room = Math.round(to - from - 18);
      m.textContent = text; m.dataset.over = over; m.style.maxWidth = "none"; const whole = m.getBoundingClientRect().width <= room;
      m.style.right = Math.round(line.right - to) + "px"; m.style.maxWidth = Math.max(0, room) + "px";
      m.style.visibility = room < 120 ? "hidden" : ""; // under about a dozen letters, "A pa…" says nothing
      return whole;
    };
    const kids = [...bar.children], short = flash!.replace(/ R\u00a0tries .*/, "");
    if (put(flash!, "", end(kids), save.left - 18) || !bar.querySelector(".mb-dress")) return;
    const from = Math.min(clip, end(kids.filter((el) => el !== $("mbKeys"))));
    if (!put(flash!, "keys", from, save.left - 18) && !put(short, "keys", from, save.left - 18)) put(short, "keys save", from, line.right - 10);
  }
  /** IO calls this each time its unsaved-changes flag changes, after setting the flag, so the Save dot reads IO's own flag. */
  function setSaveStatus(text: string, warn?: boolean) {
    saveStatus = { text, warn: !!warn }; renderStatus();
    const dirty = IO.isDirty();
    $("btnSave").classList.toggle("dirty", dirty);
    $("btnSave").title = "Save the map as a .battlemap.json file (Ctrl+S). " + (dirty ? "It has unsaved changes." : "No unsaved changes.");
  }
  /** Short messages go to the status bar, off the map. Errors get one dismissible banner. again: a banner the DM has seen before never takes the place of an error. */
  function toast(message: string, kind?: "error" | "warn", holds?: () => boolean, again?: boolean) {
    if (again && $("toasts").querySelector(".error")) return;
    if (kind === "error" || kind === "warn") { // a banner that stays until dismissed or nine seconds pass
      const el = h("button", { class: "toast " + kind, type: "button", title: "Dismiss", text: message, onclick: () => el.remove() });
      $("toasts").replaceChildren(el); bannerHolds = holds; setTimeout(() => el.remove(), 9000); renderStatus(); return;
    }
    flash = message; flashHolds = holds; clearTimeout(flashTimer!); flashTimer = setTimeout(() => { flash = null; renderStatus(); }, 4200); renderStatus();
  }

  /* ---------------- modals ---------------- */
  /* Whether a button of the mouse, a finger or a pen is down (settleArrival). These listen ahead of the guard below, which can stop an event. */
  let pointerHeld = false;
  window.addEventListener("pointerdown", () => { pointerHeld = true; }, true);
  for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, () => { pointerHeld = false; }, true);
  window.addEventListener("blur", () => { pointerHeld = false; }); // the page's own blur only: a press also blurs whatever had the keyboard
  /* The keyboard after a window. A DM who opened it with Enter or Space gets the keyboard back on what was pressed; after a mouse, and after a key that
     presses nothing (?, Ctrl+V), it goes to the map, so that the single-letter keys and Tab work as before, also when a button that was clicked
     earlier still has the keyboard. fromMenu: the menu item that had the keyboard when its menu closed, and the button of that menu. */
  let byKey = false, fromMenu: { item: Element; button: HTMLElement | null } | null = null;
  let opener: (() => HTMLElement | null) | null = null, openedOn: GridMap | null = null, handedBack: HTMLElement | null = null; // openedOn: the map when the window opened
  for (const type of ["keydown", "pointerdown"]) window.addEventListener(type, (ev) => { const k = (ev as KeyboardEvent).key; byKey = k === "Enter" || k === " "; fromMenu = null; }, true); // a pointer event has no key
  /** How to find that button again once the window is gone, also when its part of the page has been built anew. Null when no button or field opened it. */
  function openerOf(at: Element | null): (() => HTMLElement | null) | null {
    if (!at || at === document.body || at === $("cv")) return null;
    const el = at as HTMLElement, id = el.id, row = el.closest("#lvRows") ? el.dataset.i : undefined, box = el.parentElement?.closest("[id]")?.id ?? "", text = el.textContent;
    return () => el.isConnected ? el : id ? document.getElementById(id) : row !== undefined ? $("lvRows").querySelector<HTMLElement>('.lv[data-i="' + row + '"]')
      : [...document.getElementById(box)?.querySelectorAll("button") ?? []].find((b) => b.textContent === text) ?? null;
  }
  /** Puts the keyboard where it belongs after a window: on the button that find names, else on the map. A window that brought another map leaves it on the map. */
  function giveBack(find: typeof opener, map: GridMap | null) {
    const el = map === S().map && find ? find() : null;
    el?.focus({ preventScroll: true });
    if (!el || document.activeElement !== el) { focusMap(); return; }
    handedBack = el;
    // What the window did can build that part of the page again, a moment later: a renamed level draws its list anew.
    setTimeout(() => { if (!modalOpen() && document.activeElement === document.body) giveBack(find, map); }, 0);
  }
  /** Waits until a press is over, so that nothing changes under it: WebKit drops the click when the text under the pointer was replaced since the press, and a
      row that moved gets a click that was meant for another one. At most two seconds, because a menu of the browser can swallow the release. */
  const released = async () => { for (let i = 0; pointerHeld && i < 50; i++) await new Promise((resolve) => setTimeout(resolve, 40)); };
  /* The second press of a double click belongs to what the first one hit, not to the question, the window or the map that has just come up under the
     pointer: it may not answer, close or draw anything. So for a moment after any window closes, or Home or a question that protects a map opens, a press
     at the place of the last one does nothing. A key in between ends it: that is somebody who answered by keyboard and clicks again. So does a press
     anywhere else: that one is meant, and so are the presses after it. */
  const TWICE_MS = 700, TWICE_PX = 24;
  let press = { x: -99, y: -99 }, swappedAt = -TWICE_MS, ignored = false;
  window.addEventListener("keydown", () => { press.x = -99; }, true);
  for (const type of ["pointerdown", "click", "dblclick"] as const) window.addEventListener(type, (ev) => {
    if (type === "pointerdown") {
      ignored = (ignored && !(ev as PointerEvent).isPrimary) || performance.now() - swappedAt < TWICE_MS && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) < TWICE_PX;
      if (!ignored) swappedAt = -TWICE_MS;
      press = { x: ev.clientX, y: ev.clientY };
    }
    if (ignored && (type === "pointerdown" || ev.detail)) { ev.preventDefault(); ev.stopImmediatePropagation(); } // detail 0: a click by the keyboard
  }, true);
  const guardTwice = () => { swappedAt = performance.now(); };
  /** A finger that closed a window or a menu by tapping beside it has done its one thing. The browser sends its click only when it lifts, to whatever lies there by then, and a second finger may land meanwhile: both do nothing. A mouse and a pen are left as they are. */
  const tapDone = (ev: PointerEvent) => { if (ev.pointerType === "touch") { ignored = true; ev.preventDefault(); ev.stopImmediatePropagation(); } };
  /** On opening, only the windows where a stray press loses work: in the others a second click at once is meant. A window opened from another window is
      guarded too, whatever it is, because the first one closes (closeModal). */
  const guardOpened = () => { if ($("modalRoot").querySelector(".home, .loses")) guardTwice(); };
  /** Whether the dialog that is on screen now still is, for an action that has to wait: leaving the dialog calls it off. Undefined with no dialog. */
  function whileOpen() { const box = $("modalRoot").firstElementChild; return box ? () => box.isConnected : undefined; }
  /** The window that was made, or null when the one on screen would not close. */
  function openModal(content: unknown[], onClose?: (() => void) | null, extraClass?: string): HTMLElement | null {
    if (modalOpen() && !closeModal()) return null; // the window before has given the keyboard back, so a window from a window keeps the first button
    closeMenu(); hoverCard.hide(true);
    const at = document.activeElement, from = fromMenu && (at === fromMenu.item || at === document.body) ? fromMenu.button : at;
    opener = byKey ? openerOf(from) : null; openedOn = S().map;
    const root = $("modalRoot"), box = h("div", { class: "modal" + (extraClass ? " " + extraClass : ""), role: "dialog", "aria-modal": "true" }, content);
    root.replaceChildren(box); root.hidden = false; $("app").inert = true; guardOpened(); // inert: Tab stays out of the page behind the window
    const title = box.querySelector("h1"); // the heading names the window for a screen reader
    if (title) { title.id = "modalTitle"; box.setAttribute("aria-labelledby", title.id); }
    root.onpointerdown = (ev) => { if (ev.target === root && closeModal()) tapDone(ev); };
    modalCleanup = onClose || (() => {});
    const first = box.querySelector<HTMLElement>("[data-autofocus]") || box.querySelector<HTMLElement>("button, input");
    if (first) { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }
    box.scrollTop = 0;
    return box;
  }
  function closeModal() {
    const root = $("modalRoot");
    if (root.hidden || root.querySelector(".mat-dialog[data-drawing]")) return false;
    guardTwice(); root.hidden = true; $("app").inert = false; root.replaceChildren(); closePopup = null;
    const back = opener, map = openedOn; opener = null;
    const fn = modalCleanup; modalCleanup = null; if (fn) fn();
    if (!document.activeElement || document.activeElement === document.body) giveBack(back, map); // a closed dialog would leave the keyboard on the page body
    return true;
  }
  const modalOpen = () => !$("modalRoot").hidden;
  /* A 6 x 3 room drawn in a 7 x 3.5-cell window, so the room fills the card and large
     objects stay inside its walls. The canvas is 7 cells wide at a whole number of pixels per cell. */
  const CHEVRON = '<svg class="i" viewBox="0 0 16 16"><path d="M4 6l4 4 4-4"/></svg>';
  /** One row of a Style list: the style drawn in this setting, its name, and when to pick it. */
  function styleRow(id: string, setting: Setting, on: boolean, onPick: (id: string) => void) {
    const cv = h("canvas", { width: 160, height: 80, "aria-hidden": "true" });
    settingPreview(cv, setting, id);
    return h("button", { type: "button", class: "style-row" + (on ? " on" : ""), "data-style": id, role: "option", "aria-selected": on ? "true" : "false", onclick: () => onPick(id) },
      cv, h("span", {}, h("span", { class: "style-top" }, h("b", { text: Render2D.STYLES[id].name }), isBetaStyle(id) ? betaTag() : null), h("small", { text: STYLE_INFO[id] || "" })));
  }
  /** A style that ships as a beta: the Print look. Its name stays "Print"; the pickers add a small Beta label next to it. */
  const isBetaStyle = (id: string) => id === "print";
  const betaTag = () => h("span", { class: "beta", text: "Beta" });
  /** The text of a style's <option>, where a label cannot hold a span. */
  const styleOptionText = (id: string) => Render2D.STYLES[id].name + (isBetaStyle(id) ? " (beta)" : "");
  /** The picker's Style dropdown (A1): a "Style" label outside a button that shows the style's picture and name.
      The list closes on a pick, a click outside it, or Esc (the window's Esc handler asks closePopup first). */
  let closePopup: (() => void) | null = null;
  function styleDropdown(getStyle: () => string, getSetting: () => Setting, onPick: (id: string) => void) {
    const cv = h("canvas", { width: 96, height: 48, "aria-hidden": "true" }), name = h("span");
    const list = h("div", { class: "sdd-list", role: "listbox", "aria-label": "Map style" });
    list.hidden = true;
    const button = h("button", { type: "button", class: "sdd-btn", id: "new-style", "aria-haspopup": "listbox", "aria-expanded": "false", onclick: () => setOpen(list.hidden) }, cv, name);
    button.insertAdjacentHTML("beforeend", CHEVRON);
    const wrap = h("div", { class: "sdd" }, h("span", { class: "sdd-label", text: "Style" }), button, list);
    const outside = (ev: Event) => { if (!wrap.contains(ev.target as Node)) setOpen(false); };
    function setOpen(open: string | boolean) {
      list.hidden = !open; button.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        list.replaceChildren(...Object.keys(Render2D.STYLES).map((id) => styleRow(id, getSetting(), id === getStyle(), (v) => { setOpen(false); onPick(v); paint(); button.focus(); })));
        document.addEventListener("pointerdown", outside, true);
        closePopup = () => { setOpen(false); button.focus(); };
        const on = list.querySelector<HTMLElement>(".on"); if (on) on.focus();
      } else { document.removeEventListener("pointerdown", outside, true); closePopup = null; }
    }
    function paint() {
      const id = getStyle();
      settingPreview(cv, getSetting(), id);
      name.replaceChildren(Render2D.STYLES[id].name, ...(isBetaStyle(id) ? [betaTag()] : [])); // replaceChildren would write a null as the text "null"
      button.title = "Style: " + Render2D.STYLES[id].name + ". " + (STYLE_INFO[id] || "") + " The previews and the new map use it.";
    }
    paint();
    return { el: wrap, paint };
  }
  /** The Blank canvas row's picture: an empty grid with a plus in its middle square. It shows at 64 by 32 px, half its drawn size, so the lines are few and bold. */
  function blankPreview(canvas: HTMLCanvasElement) {
    canvas.width = 128; canvas.height = 64;
    const c = canvas.getContext("2d")!;
    c.fillStyle = "#151b1e"; c.fillRect(0, 0, 128, 64);
    c.fillStyle = "#4b565c";
    for (let x = 14; x < 128; x += 20) c.fillRect(x - 1, 0, 2, 64);
    for (let y = 22; y < 62; y += 20) c.fillRect(0, y - 1, 128, 2);
    c.fillStyle = "#e6e2d6"; c.fillRect(56, 30, 16, 4); c.fillRect(62, 24, 4, 16);
  }
  function settingPreview(canvas: HTMLCanvasElement, setting: Setting, styleId?: string) {
    const map = makeMap({ settingId: setting.settingId, width: 8, height: 5 }), L = map.levels[0];
    for (let y = 1; y <= 3; y++) for (let x = 1; x <= 6; x++) L.cells[y][x] = makeCell(x >= 5 && setting.floorPalette[1] ? setting.floorPalette[1] : setting.defaultTerrain);
    Generators.wallOffEmpty(L);
    setEdge(L, 1, 2, "w", { type: "door", variant: "wood", state: "closed" });
    const picks = setting.objectPalette.filter((id) => CATALOG_BY_ID[id] && id !== "player_start");
    [[2, 1], [4, 2], [5, 1]].forEach(([x, y], i) => { if (picks[i]) L.objects.push(clampObject(L, makeObject(picks[i], x, y, 0))); });
    const z = canvas.width / 7;
    Render2D.draw(canvas.getContext("2d")!, canvas.width, canvas.height, { map, level: L, pxPerCell: z, originX: -0.5 * z, originY: -0.75 * z, dpr: 2, styleId: styleId || "tactical", showGrid: true, overlay: {} });
  }
  /** One setting card: its preview, name and (unless compact) blurb. New map and the setting picker under the chip both build their cards here. */
  function settingCard(s: Setting, styleId: string, o: { w: number; h: number; compact?: boolean; title: string; onclick: (ev: MouseEvent) => void }) {
    const cv = h("canvas", { width: o.w, height: o.h });
    settingPreview(cv, s, styleId);
    return h("button", { type: "button", class: "setting-card" + (o.compact ? " compact" : ""), "data-setting": s.settingId, title: o.title, onclick: o.onclick }, cv, h("strong", { text: s.name }), o.compact ? null : h("small", { text: s.blurb }));
  }
  /* Picker category colours come from the art (stone, timber, plaster, grass, sea), so brass
     keeps meaning "selected". A group missing here falls back to the muted text colour. */
  const GROUP_COLOURS: Record<string, string> = { "Underground": "#9a8fb0", "Buildings": "#c48a52", "Settlements": "#c9b27c", "Wilderness": "#74b35c", "Sea and shore": "#4fa3d1" };
  /** Says that a setting names no generator (Generators.hasGenerator), where a starter layout was asked for. */
  const noStarter = (settingId: string, then = "") => toast("The " + getSetting(settingId).name + " setting has no starter layout." + then, "error");
  const hazardNames: Record<string, string[]> = {};
  /** The hazards a default map of this setting really contains, most common first. Generators are
      deterministic, so this is worked out once per setting, the first time it is chosen. */
  function settingHazards(settingId: string) {
    if (!Generators.hasGenerator(settingId)) return [];
    if (!hazardNames[settingId]) {
      const map = Generators.newMap(settingId, "gridwalk", { levels: Generators.defaultLevels(settingId), width: DEFAULT_SIZE, height: DEFAULT_SIZE }), count: Record<string, number> = {};
      for (const L of map.levels) for (const q of L.objects) { const en = CATALOG_BY_ID[q.typeId]; if (en && en.category === "hazard") count[en.name] = (count[en.name] || 0) + 1; }
      hazardNames[settingId] = Object.keys(count).sort((a, b) => count[b] - count[a]);
    }
    return hazardNames[settingId];
  }
  /** "spike traps, deep water and pits": plural for countable hazards, at most four names. */
  function hazardList(names: string[]) {
    const n = names.slice(0, 4).map((x) => { x = x.toLowerCase(); return /(water|gas|ice|fire|lava|quicksand|brambles|rocks)$/.test(x) ? x : x + "s"; });
    return n.length < 2 ? n.join("") : n.slice(0, -1).join(", ") + " and " + n[n.length - 1];
  }
  /** Home (home-dialog.ts). back: the picker it was opened from, which its Back and New map buttons reopen, filled as it was. replaceAnyway: the DM has already agreed to go on without the open map. */
  function openHomeScreen(back?: () => void, replaceAnyway?: boolean) {
    IO.flushAutosave(); // an edit may still wait for its autosave, and a map with no save yet would be missing from the list. A refused save says so itself, and Home opens all the same
    const map = S().map, again = back && (() => { if (!modalOpen() && S().map === map) back(); }); // not over another dialog, or over a map just opened from Home
    openHome({ h, openModal, closeModal, confirmBox, toast, openMap: (id) => IO.openEarlier(id, replaceAnyway, whileOpen()), newMap: back || (() => openNewMap(false)), pickFile: () => IO.pickFile(replaceAnyway),
      openSample: (sm) => { if (replaceAnyway) openSample(sm); else IO.whenSafe(() => openSample(sm), () => askToReplace("The sample map “" + sm.name + "”", "Open anyway", () => openSample(sm)), false, whileOpen()); } }, S().styleId, { back: again });
  }
  /** Put a sample map on screen. It replaces the open map, so the caller has made sure of that one (IO.whenSafe). */
  function openSample(sm: SampleMap) {
    Editor.setMap(Generators.sample(sm.id)); IO.mapArrived("sample"); IO.markClean("Sample map"); closeModal();
    toast(sm.name + ": " + sm.blurb + ". Press Tab on the map to walk it.");
  }
  /** Show the picker's Earlier maps button only while there is something to list, and name the map that Continue opens. With no map to continue, because
      another tab removed it, that button goes. */
  function showEarlier() {
    const go = document.getElementById("new-continue"), auto = go && IO.peekAutosave();
    if (go && auto) { go.title = go.firstElementChild!.textContent = "Continue “" + auto.name + "”"; Keeper.continueNamed(); }
    else if (go) { if (document.activeElement === go) $("new-create").focus({ preventScroll: true }); go.remove(); }
    const inPicker = document.getElementById("new-earlier"); if (!inPicker) return;
    inPicker.hidden = !Keeper.any();
    const row = inPicker.parentElement as HTMLElement; row.hidden = row.children.length === 1 && inPicker.hidden; // an empty row would leave a gap
  }
  /** The New map dialog's line about the open map. It may only promise what is true. */
  function replaceNote(): string {
    const fate = IO.openMapFate();
    return "This replaces the map you have open" + (fate === "kept" ? ". Yours stays in this browser: to go back to it, choose File, then\u00a0Home." : fate === "unchanged" ? ", which you have not\u00a0changed." : ". Save it first if you want to keep\u00a0it.");
  }
  /** What the New map window holds, so that coming back from Home finds it as it was left. */
  interface Picked { chosen: string; blank: boolean; name: string; width: string; height: string; seed: string; density: string; hazards: string; previewStyle: string; styleTouched: boolean; shaping: boolean; shape: ShapeId | null }
  function openNewMap(firstRun?: boolean, replaceAnyway?: boolean, safe?: boolean, kept?: Picked) {
    // Everything in this dialog replaces the open map. Ask before it opens, not on Create, so an answer never throws away what was typed in it.
    if (!firstRun && !replaceAnyway && !safe) { IO.whenSafe(() => openNewMap(false, false, true, kept), () => askToReplace("A new map", "New map anyway", () => openNewMap(false, true, false, kept)), false, whileOpen()); return; }
    let chosen = kept ? kept.chosen : firstRun ? "dungeon" : getSetting(S().map.settingId).settingId; // the picker offers known settings only
    const name = h("input", { id: "new-name", type: "text", value: "", placeholder: "Untitled map", autocomplete: "off" });
    const width = h("input", { id: "new-width", type: "number", min: 5, max: 100, value: DEFAULT_SIZE }), height = h("input", { id: "new-height", type: "number", min: 5, max: 100, value: DEFAULT_SIZE });
    const seed = h("input", { id: "new-seed", type: "text", placeholder: "Seed (optional)", autocomplete: "off" });
    const density = h("select", { id: "new-density" }, [["sparse", "Sparse"], ["normal", "Normal objects"], ["busy", "Busy"]].map(([v, t]) => h("option", { value: v, text: t }))), hazards = h("select", { id: "new-hazards" }, [["none", "No hazards"], ["normal", "Some hazards"], ["many", "Many hazards"]].map(([v, t]) => h("option", { value: v, text: t })));
    density.value = kept ? kept.density : "normal"; hazards.value = kept ? kept.hazards : "normal";
    if (kept) [name.value, width.value, height.value, seed.value] = [kept.name, kept.width, kept.height, kept.seed];
    // A setting card makes a starter layout; the Blank canvas card makes an empty grid. The last choice is remembered
    // (gridwalk.newMapStarter: false means blank), so a DM who starts blank finds the Blank canvas card chosen.
    let blank = kept ? kept.blank : store.get("newMapStarter") === false;
    const settingSel = h("select", { id: "new-setting" }, SETTING_GROUPS.map((g) => h("optgroup", { label: g }, SETTINGS.filter((s) => s.group === g).map((s) => h("option", { value: s.settingId, text: s.name })))));
    settingSel.value = chosen;
    settingSel.onchange = () => { chosen = settingSel.value; syncSide(); };
    const settingLabel = h("label", { for: "new-setting", title: "The setting decides the floors, walls and objects you are offered, and the first-person look. You can change it later." }, "Setting", settingSel);
    // One short line under each option, and a fuller tooltip on its label. The size, objects,
    // hazards and starter lines follow the current choices.
    const hint = (text: string) => h("small", { class: "picker-hint", text });
    const sizeHint = hint(""), genHint = hint(""), densHint = hint(""), hazHint = hint("");
    sizeHint.classList.add("keep"); // the size in feet stays on a short window; see head.html
    const seedRow = h("label", { for: "new-seed", title: "Any word or number. The same seed, setting, size and options always build the same map. The seed is shown after the map is made, so you can rebuild or share it." }, "Seed", seed, hint("The same seed rebuilds the same map. Leave it blank for a new one."));
    const genOpts = h("div", { class: "picker-gen" }, genHint, seedRow,
      h("label", { for: "new-density", title: "How much furniture and how many props to place. Doors, stairs and lights are never removed." }, "Objects", density, densHint),
      h("label", { for: "new-hazards", title: "Traps and dangerous ground, such as pits, webs or thin ice. Each one gets a DC from 11 to 16." }, "Hazards", hazards, hazHint));
    const chosenCap = h("span", { class: "set-group" }), chosenName = h("strong", { class: "picker-chosen-name" }), chosenBlurb = h("small", { class: "picker-chosen-blurb" });
    const createBtn = h("button", { class: "btn primary picker-create", type: "button", id: "new-create", text: "Create map", "data-autofocus": true, onclick: () => create() });
    // Twelve maps by shape (shape-finder.ts), for the Dungeon setting. While it is open it takes the place of the list of settings, and the seed and
    // Create map go: each picture is made from its own seed.
    const shapeBtn = h("button", { class: "btn", type: "button", id: "new-shape", text: "Choose a\u00a0shape…", title: "Twelve pictures of maps with the shape you ask for", onclick: () => setShaping(true) });
    const make = h("div", { class: "picker-make" }, createBtn, shapeBtn);
    // The head of the window, which says what is on screen below it.
    const headTitle = h("h1"), headText = h("p");
    function headSays(on: boolean) {
      headTitle.textContent = on ? "Pick a map" : "Pick a setting";
      headText.textContent = on ? "Each picture is a Dungeon map with your size, objects and hazards. A click on one makes that\u00a0map."
        : "Each setting brings its own floors, walls, objects and first-person look. Double-click a setting to start, or choose one and set its options before you create the\u00a0map.";
    }
    headSays(false);
    let shaping = false;
    /** What a starter layout is made with, apart from its setting and seed. */
    const options = () => ({ levels: Generators.defaultLevels(chosen), width: clamp(Math.round(Number(width.value) || DEFAULT_SIZE), 5, 100), height: clamp(Math.round(Number(height.value) || DEFAULT_SIZE), 5, 100), density: density.value as Density, hazards: hazards.value as HazardLevel });
    function setShaping(on: boolean, shape: ShapeId | null = null) {
      shaping = on;
      headSays(on);
      index.hidden = list.hidden = make.hidden = seedRow.hidden = genHint.hidden = on;
      finder.el.hidden = !on;
      finder.choose(shape);
      if (!on) { shapeBtn.focus(); return; }
      finder.el.querySelector<HTMLElement>(".shape-choice")!.focus({ preventScroll: true });
      const box = dialog();
      if (scroller() === box) box.scrollTop += finder.el.getBoundingClientRect().top - box.getBoundingClientRect().top - 8; // on a narrow window the pictures may be far above the button
    }
    function syncSide() {
      const st = getSetting(chosen);
      chosenCap.textContent = blank ? "Blank canvas" : "Setting";
      chosenName.textContent = blank ? "Empty grid" : st.name;
      chosenBlurb.textContent = blank ? "Floors, walls and objects come from the setting you choose below." : st.blurb;
      settingLabel.hidden = !blank; genOpts.hidden = blank;
      shapeBtn.hidden = blank || chosen !== "dungeon";
      if (settingSel.value !== chosen) settingSel.value = chosen;
      createBtn.textContent = blank ? "Create blank map" : "Create map";
      cards.forEach((c, i) => c.classList.toggle("on", !blank && SETTINGS[i].settingId === chosen));
      blankCard.classList.toggle("on", blank);
      if (styleDd) styleDd.paint();
      const w = Math.round(Number(width.value)), hh = Math.round(Number(height.value));
      if (w >= 5 && w <= 100 && hh >= 5 && hh <= 100) sizeHint.replaceChildren(h("b", { text: w * GRID_FEET + " × " + hh * GRID_FEET + " ft." }), " Each square is " + GRID_FEET + " feet wide.");
      else sizeHint.textContent = "Sizes run from 5 to 100 squares, so this will be adjusted.";
      const floors = Generators.defaultLevels(chosen);
      genHint.textContent = "A starter layout: rooms, doors and objects to start from. Everything stays editable." + (floors > 1 ? " " + st.name + " starts with " + (({ 2: "two", 3: "three", 4: "four" } as Record<number, string>)[floors] || floors) + " floors." : "") + " For an empty grid, choose Blank canvas.";
      densHint.textContent = ({ sparse: "About half the furniture and props. Doors, stairs, lights and traps all stay.", normal: "The usual furniture and props for this setting.", busy: "The usual furniture and props, plus extra props across each floor." } as Record<string, string>)[density.value];
      const haz = settingHazards(chosen);
      hazHint.textContent = ({
        none: "No traps or dangerous ground.",
        normal: haz.length ? "This setting places " + (haz.length > 4 ? "hazards such as " : "") + hazardList(haz) + "." : "This setting places no hazards on its own. Choose Many to add pits and spike traps.",
        many: haz.length ? "Adds more hazards of the kinds this setting uses." : "Adds pits and spike traps.",
      } as Record<string, string>)[hazards.value];
      finder.changed();
    }
    [width, height].forEach((el) => el.addEventListener("input", syncSide));
    [density, hazards].forEach((el) => el.addEventListener("change", syncSide));
    // The previews start in Tactical. The Style dropdown on the category row redraws them in another style, and the
    // new map then opens in that style; a map made without touching it keeps the current style.
    let previewStyle = kept ? kept.previewStyle : "tactical", styleTouched = !!kept && kept.styleTouched, styleDd: { el: HTMLElement; paint: () => void } | null = null;
    const finder = shapeFinder({ h, newSeed: randomSeed, request: () => ({ settingId: chosen, opts: options(), styleId: previewStyle }), pick: (sd) => create(sd), leave: () => setShaping(false) });
    finder.el.hidden = true;
    const choose = (id: string | null) => { if (id === null) blank = true; else { blank = false; chosen = id; } store.set("newMapStarter", !blank); syncSide(); };
    const cards = SETTINGS.map((s) => {
      const b = settingCard(s, previewStyle, { w: 560, h: 280, title: "Double-click to create a starter layout", onclick: () => choose(s.settingId) });
      b.ondblclick = () => { choose(s.settingId); create(); };
      return b;
    });
    const blankCv = h("canvas");
    blankPreview(blankCv);
    const blankCard = h("button", { type: "button", class: "setting-card blank-card", id: "new-blank", title: "An empty grid. Double-click to create it in the setting chosen among the other options.", onclick: () => choose(null) },
      blankCv, h("strong", { text: "Blank canvas" }), h("small", { text: "An empty grid. Pick its setting with the other\u00a0options." }));
    blankCard.ondblclick = () => { choose(null); create(); };
    styleDd = styleDropdown(() => previewStyle, () => getSetting(chosen), (id) => {
      if (id === previewStyle) return;
      previewStyle = id; styleTouched = true;
      cards.forEach((c, i) => settingPreview(c.querySelector<HTMLCanvasElement>("canvas")!, SETTINGS[i], previewStyle));
    });
    /** picked: the seed of the picture that was clicked. It takes the place of the seed field. */
    function create(picked?: string) {
      const opts = options(), { width: w, height: hh } = opts, nm = name.value.trim() || "Untitled map";
      if (!blank) {
        if (!Generators.hasGenerator(chosen)) { noStarter(chosen, " Choose Blank canvas to start from an empty grid."); return; }
        const sd = picked || seed.value.trim() || randomSeed();
        Editor.setMap(Generators.newMap(chosen, sd, opts, nm)); IO.mapArrived("starter");
        rememberGen(Object.assign({ settingId: chosen, seed: sd }, opts));
        toast("Generated a starter layout for " + getSetting(chosen).name + " from seed “" + sd + "”. Everything is editable.");
      } else {
        Editor.setMap(makeMap({ name: nm, settingId: chosen, width: w, height: hh })); IO.mapArrived("blank");
        toast("New blank " + getSetting(chosen).name.toLowerCase() + " map, " + w + " x " + hh + " squares. Try the Room tool (M) to start.");
      }
      if (styleTouched) { Editor.setOption("styleId", previewStyle); store.set("style", previewStyle); }
      IO.markClean("New map"); closeModal();
    }
    const auto = IO.peekAutosave();
    const sample = h("select", { id: "new-sample", "aria-label": "Open a sample map" }, [h("option", { value: "", text: "Open a sample map…" })].concat(Generators.SAMPLES.map((sm) => h("option", { value: sm.id, text: sm.name + " (" + sm.blurb + ")" }))));
    sample.onchange = () => { const sm = Generators.SAMPLES.find((x) => x.id === sample.value); if (sm) openSample(sm); };
    // Each category is a panel with its colour as a dot, one under another; Blank canvas is a single row above them. The index
    // above the list jumps to one and lights the one in view. The last categories cannot scroll to the top, so a click pins its button
    // until the list is scrolled by hand.
    const BLANK = "Blank canvas";
    const groups = [{ g: BLANK, mine: [blankCard] }].concat(SETTING_GROUPS.map((g) => ({ g, mine: cards.filter((c, i) => SETTINGS[i].group === g) })).filter((x) => x.mine.length));
    const tint = (g: string) => "--g: " + (GROUP_COLOURS[g] || "var(--muted)");
    // Blank canvas has no panel or heading of its own: the row says its name.
    const list = h("div", { class: "picker-settings" }, groups.map(({ g, mine }) => g === BLANK
      ? h("section", { class: "blank-panel", "data-group": g, "aria-label": g }, mine)
      : h("section", { class: "set-panel", "data-group": g, style: tint(g) },
        h("h2", { class: "set-panel-head" }, h("i"), g, h("small", { text: mine.length + (mine.length === 1 ? " setting" : " settings") })),
        h("div", { class: "settings" }, mine))));
    let pinned: string | null = null;
    // What scrolls: the list, or the whole dialog on a narrow window, where the category buttons stay on top of the list.
    const dialog = () => list.closest<HTMLElement>(".modal")!;
    const scroller = () => (window.getComputedStyle(list).overflowY === "visible" ? dialog() : list);
    /** How far down to scroll for a category to start at the top. */
    const topOf = (s: HTMLElement, box: HTMLElement) => s.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientTop + box.scrollTop - (box === list ? 2 : index.offsetHeight + 8);
    const light = (g: string) => index.querySelectorAll<HTMLElement>("button[data-g]").forEach((b) => b.classList.toggle("here", b.dataset.g === g));
    const index = h("nav", { class: "picker-index", "aria-label": "Jump to a category" }, groups.map(({ g, mine }) =>
      h("button", { type: "button", "data-g": g, style: tint(g), onclick: () => {
        pinned = g; light(g);
        const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const box = scroller();
        box.scrollTo({ top: topOf(list.querySelector<HTMLElement>('[data-group="' + g + '"]')!, box), behavior: smooth ? "smooth" : "auto" });
      } }, h("i"), g, g === BLANK ? null : h("small", { text: String(mine.length) }))), styleDd.el);
    const spy = () => {
      if (pinned) return;
      let here = groups[0].g;
      const box = scroller();
      for (const s of list.querySelectorAll<HTMLElement>("section[data-group]")) if (topOf(s, box) <= box.scrollTop + 38) here = s.dataset.group!;
      if (box.scrollTop + box.clientHeight >= box.scrollHeight - 2) here = groups[groups.length - 1].g;
      light(here);
    };
    const follow = (box: HTMLElement) => {
      box.addEventListener("scroll", spy, { passive: true });
      ["wheel", "touchstart", "keydown", "pointerdown"].forEach((ev) => box.addEventListener(ev, () => { if (scroller() === box) pinned = null; }, { passive: true }));
    };
    syncSide();
    openModal([
      h("div", { class: "picker-head" },
        h("div", {},
          headTitle,
          headText,
          firstRun ? null : h("p", { class: "picker-warn", text: replaceNote() }))),
      h("div", { class: "picker-body" },
        h("div", { class: "picker-main" }, index, list, finder.el),
        h("aside", { class: "picker-side" },
          h("div", { class: "picker-chosen" }, chosenCap, chosenName, chosenBlurb),
          settingLabel,
          h("label", { for: "new-name", title: "The map's title. Saving uses it as the file name, for example untitled-map.battlemap.json." }, "Map name", name, hint("Saving uses this as the file name.")),
          h("div", { class: "picker-sizebox" },
            h("div", { class: "picker-size" },
              h("label", { for: "new-width", title: "How many " + GRID_FEET + "-foot squares wide, from 5 to 100." }, "Width (squares)", width),
              h("label", { for: "new-height", title: "How many " + GRID_FEET + "-foot squares tall, from 5 to 100." }, "Height (squares)", height)),
            sizeHint),
          genOpts,
          make,
          h("div", { class: "picker-other" },
            h("span", { class: "set-group", text: "Or open" }),
            h("div", { class: "picker-pair" }, auto ? h("button", { class: "btn", type: "button", id: "new-continue", title: "Continue “" + auto.name + "”", onclick: () => { void IO.restoreAutosave(whileOpen()); showEarlier(); } }, h("span", { text: "Continue “" + auto.name + "”" })) : null,
              h("button", { class: "btn", type: "button", id: "new-earlier", text: "Earlier maps…", title: "The maps you worked on before, as pictures", onclick: () => { const left: Picked = { chosen, blank, name: name.value, width: width.value, height: height.value, seed: seed.value, density: density.value, hazards: hazards.value, previewStyle, styleTouched, shaping, shape: finder.shape() }; openHomeScreen(() => openNewMap(firstRun, replaceAnyway, false, left), replaceAnyway); } })),
            sample,
            h("button", { class: "btn", type: "button", id: "new-load", text: "Load a file", onclick: () => { closeModal(); IO.pickFile(replaceAnyway); } })))),
    ], () => finder.stop(), "picker"); // every way out ends the search and drops its pictures
    if (!list.isConnected) return; // a dialog that is still drawing stays open, and this one did not open
    showEarlier();
    follow(list); follow(dialog());
    if (kept && kept.shaping) setShaping(true, kept.shape);
    spy();
    void Keeper.refresh(); // another tab may have kept a map since
  }
  const SHORTCUTS: [string, string][] = [
    ["Select", "V"], ["Measure a distance (Shift+drag for a radius)", "T"], ["Erase: click one thing, drag an area", "X"], ["Brush (paint floor)", "B"], ["Room (floor + walls)", "M"], ["Wall", "W"], ["Door", "D"], ["Object", "O"], ["Prebuilt room or scene", "P"], ["Another arrangement (Object, then Dress a room)", "R"],
    ["Rotate", "R"], ["Delete selection", "Delete"], ["Mark an area (Select, then Area in the line along the bottom)", "Drag"], ["Copy, cut, paste objects or an area", "Ctrl+C, X, V"], ["Duplicate", "Ctrl+D"], ["Select all objects, or the whole level with Area", "Ctrl+A"], ["Add to selection", "Shift+click"],
    ["Nudge selection / pan", "Arrow keys"], ["Undo, also while walking", "Ctrl+Z"], ["Redo, also while walking", "Ctrl+Y"], ["Save JSON, also while walking", "Ctrl+S"], ["Open a map file, also while walking", "Ctrl+O"],
    ["Erase with any tool", "Alt+drag"], ["Fill rectangle (Brush)", "Shift+drag"], ["Erase floor only (was the Erase brush)", "X, then Floor only"], ["Brush size, also for Scatter", "[ and ]"],
    ["Pan", "Space+drag, right drag"], ["Zoom", "Wheel, + and -"], ["Fit map to window", "0"], ["Grid, light, level below", "G, L, H"],
    ["Walk view (first person), when the map has the keyboard (click it first)", "Tab"], ["Back to the map from Walk", "Tab or Esc"], ["Move between buttons and fields", "Tab, Shift+Tab"], ["In first person: move, run", "WASD, Shift"], ["In first person: open a door, use stairs", "E"], ["In first person: walk through doors", "F"], ["In first person: walk through walls", "G"],
    ["In first person: look with the mouse (the Walk bar picks Hold and drag or Mouse lock)", "Drag on the view, or click it"], ["In first person: turn, move", "Arrow keys"], ["In first person, Mouse lock: free the mouse and take it back", "M"],
    ["Cancel, deselect, leave first person", "Esc"], ["This cheat sheet, also while walking", "?"],
  ];
  function openHelp() {
    const results = h("ul", { class: "checks" });
    openModal([
      h("h1", { text: "Keyboard shortcuts" }),
      h("p", { text: "Shortcuts work while the pointer is on the map. They pause while you type in a field. In Bird's-eye, no shortcut changes the map, but the panel still works. Ctrl+S and Ctrl+O save and open there\u00a0too." }),
      h("p", { text: "Walk shows the DM's own view, with traps and\u00a0creatures." }),
      h("dl", { class: "keys" }, SHORTCUTS.map(([what, keys]) => h("div", {}, h("dt", { text: what }), h("dd", { text: keys })))),
      h("p", { class: "hint", style: "margin-top:12px", text: "First-person detail, smooth scaling, speed readings and reduce motion are under Preferences, the gear button in the top bar." }),
      results,
      h("div", { class: "foot" },
        h("div", { class: "left" }, btn("Run self-check", () => results.replaceChildren(...IO.selfCheck().map((r) => h("li", { class: r.ok ? "ok" : "bad", text: r.name + (r.detail ? ": " + r.detail : "") }))), "", "Round-trip, undo/redo, generator and catalog checks"), btn("Preferences…", openPrefs)),
        h("button", { class: "btn primary", type: "button", text: "Close", "data-autofocus": true, onclick: closeModal })),
    ]);
  }
  /** Preferences belong to this browser (gridwalk.* keys), never to the map. The control ids keep their old help- prefix because tests use them. */
  function openPrefs() {
    const rm = h("input", { id: "help-reduce-motion", type: "checkbox", checked: reduceMotionOn() }), rmNote = h("small", { id: "help-reduce-motion-note" });
    const rmFollow = h("button", { class: "btn", type: "button", id: "help-reduce-motion-follow", text: "Follow system setting" });
    const rmSync = () => {
      const own = ownReduceMotion();
      rmNote.textContent = (own ? "Set here. " : "Following your system setting. ") + "Your system setting is currently: reduce motion " + (systemReducesMotion() ? "on" : "off") + ".";
      rmFollow.hidden = !own;
    };
    rm.onchange = () => { store.set("reduceMotion", rm.checked ? "on" : "off"); Raycaster.setReduceMotion(rm.checked); rmSync(); };
    rmFollow.onclick = () => { store.del("reduceMotion"); rm.checked = reduceMotionOn(); Raycaster.setReduceMotion(rm.checked); rmSync(); };
    rmSync();
    const fpDetail = h("select", { id: "help-fp-detail" }, [["high", "High"], ["normal", "Normal"]].map(([v, t]) => h("option", { value: v, text: t })));
    fpDetail.value = fpDetailPref();
    fpDetail.onchange = () => { store.set("fpDetail", fpDetail.value); Raycaster.setDetail(fpDetail.value); };
    const fpSmooth = h("input", { id: "help-fp-smooth", type: "checkbox", checked: store.get("fpSmooth") === "on" });
    fpSmooth.onchange = () => { store.set("fpSmooth", fpSmooth.checked ? "on" : "off"); Raycaster.setSmooth(fpSmooth.checked); };
    const readings = h("input", { id: "help-readings", type: "checkbox", checked: readingsOn() });
    readings.onchange = () => { store.set("readings", readings.checked ? "on" : "off"); Raycaster.setReadings(readings.checked); }; // Bird's-eye hears the stored value change itself
    const ambBox = h("input", { id: "help-ambience", type: "checkbox", checked: store.get("ambience") === "on" });
    const ambVol = h("input", { id: "help-ambience-volume", type: "range", min: 0, max: 100, step: 1, value: ambienceVolPref(), "aria-label": "Sound volume", disabled: !ambBox.checked });
    ambBox.onchange = () => { store.set("ambience", ambBox.checked ? "on" : "off"); ambVol.disabled = !ambBox.checked; Raycaster.setAmbience(ambBox.checked, ambVol.value); };
    ambVol.oninput = () => { store.set("ambienceVolume", Number(ambVol.value)); Raycaster.setAmbience(ambBox.checked, ambVol.value); };
    const pref = (id: string, name: string, hints: unknown, ...controls: unknown[]) => h("div", { class: "pref" }, h("span", {}, h("label", { for: id, text: name }), hints), h("div", { class: "ctl" }, controls));
    openModal([
      h("h1", { text: "Preferences" }),
      h("p", { text: "These belong to this browser, not to the map. Saving or sharing a map does not carry them." }),
      pref("help-fp-detail", "First-person detail", h("small", { text: "High draws first person sharper on a fast computer, and lowers its sharpness on a slow one so walking stays smooth. Normal is the original look." }), fpDetail),
      pref("help-fp-smooth", "Smooth scaling", h("small", { text: "Softens the blocky look of first person. Off keeps the sharp square pixels." }), fpSmooth),
      pref("help-ambience", "Sound in Walk", h("small", { text: "Quiet background sound made by the browser: dripping water underground, wind under open sky, the sea near water, crackling near fire." }), ambVol, ambBox),
      pref("help-readings", "Show speed readings", h("small", { text: "Adds drawing figures to Walk and Bird's-eye, such as frames each second. They help when a view feels slow." }), readings),
      pref("help-reduce-motion", "Reduce motion", [h("small", { text: "Stops torch flicker and door animation." }), rmNote], rmFollow, rm),
      h("div", { class: "foot" }, h("button", { class: "btn primary", type: "button", text: "Close", "data-autofocus": true, onclick: closeModal })),
    ]);
  }
  /** The PNG export dialog. File > Player copy opens it with the Player copy box already ticked. */
  function openExport(asPlayer?: boolean) {
    const st = S(), L = Editor.level();
    const ppc = h("select", { id: "exp-ppc" }, [[32, "32 px per square"], [50, "50 px per square"], [70, "70 px per square (common VTT size)"], [100, "100 px per square"], [140, "140 px per square"]].map(([v, t]) => h("option", { value: v, text: t })));
    ppc.value = "70";
    const style = h("select", { id: "exp-style" }, Object.entries(Render2D.STYLES).map(([id, s]) => h("option", { value: id, text: styleOptionText(id) })));
    style.value = st.styleId;
    const grid = h("input", { id: "exp-grid", type: "checkbox", checked: st.showGrid }), labels = h("input", { id: "exp-labels", type: "checkbox", checked: true }), player = h("input", { id: "exp-player", type: "checkbox", checked: asPlayer === true }), out = h("p", { id: "exp-size" });
    const creatures = h("input", { id: "exp-creatures", type: "checkbox", checked: false }); // off unless ticked: a token could give away an ambush
    const named = namedPick("exp-named");
    const copy = h("p", { id: "exp-copy", class: "copy-line", "aria-live": "polite" }), lone = loneSecrets(L);
    const switches = () => { showCopy(copy, player.checked, labels.checked, lone); labels.disabled = player.checked; creatures.disabled = !player.checked; named.pick.disabled = !player.checked || !creatures.checked; };
    player.onchange = creatures.onchange = labels.onchange = switches;
    switches();
    const size = () => { const m = Render2D.STYLES[style.value].sketch ? 2 : 0, p = Number(ppc.value); out.textContent = "Image size: " + (L.width + m) * p + " x " + (L.height + m) * p + " px for " + L.name + "."; out.textContent = out.textContent!.replace(/ (\S+)$/, "\u00a0$1"); }; // the last two words stay together
    ppc.onchange = size; style.onchange = size; size();
    openModal([
      h("h1", { text: "Export PNG" }), h("p", { text: "Exports one level. One square is 5 ft, so pick the pixels per square your table or virtual tabletop\u00a0expects." }),
      h("div", { class: "name-row" }, h("label", { for: "exp-ppc" }, "Scale", ppc), h("label", { for: "exp-style" }, "Style", style), h("label", { class: "check", for: "exp-grid" }, grid, "Grid"), h("label", { class: "check", for: "exp-labels" }, labels, "Labels"), h("label", { class: "check", for: "exp-player" }, player, "Player copy"), h("label", { class: "check", for: "exp-creatures" }, creatures, "Creatures"), named.label),
      h("p", { class: "hint", text: PLAYER_HINT }),
      out,
      h("div", { class: "foot" }, copy, btn("Cancel", closeModal), h("button", { class: "btn primary", type: "button", text: "Export PNG", "data-autofocus": true, onclick: () => { IO.exportPng({ pxPerCell: Number(ppc.value), styleId: style.value, showGrid: grid.checked, labels: labels.checked, player: player.checked, creatures: creatures.checked, named: named.value() }); closeModal(); } })),
    ], null, "export-dialog");
  }
  /** File > Print creature standees: pick how many of each creature type on this level, and the paper. Print sends the pages to the browser's print dialog;
      Save pages as PNG is the way out when printing is blocked (a hosted viewer's frame can swallow window.print). */
  function openStandees() {
    IO.clearPrintPages(); // A cancelled print may never have fired afterprint.
    const L = Editor.level(), types = new Map<string, number>();
    for (const o of L.objects) { const e = CATALOG_BY_ID[o.typeId]; if (e && e.creature) types.set(o.typeId, (types.get(o.typeId) || 0) + 1); }
    const none = types.size === 0, paper = h("select", { id: "sb-paper" }, [["letter", "Letter (8.5 x 11 in)"], ["a4", "A4"]].map(([v, t]) => h("option", { value: v, text: t })));
    const inputs = [...types].map(([id, n]) => h("input", { id: "sb-n-" + id, type: "number", min: 0, max: 99, value: Math.min(99, n) }));
    const fields = [...types.keys()].map((id, i) => h("label", { for: "sb-n-" + id }, CATALOG_BY_ID[id].name, inputs[i]));
    const out = h("p", { id: "sb-total", class: "hint" });
    const named = namedPick("sb-named");
    const items = () => IO.standeeItems(L, Object.fromEntries(inputs.map((f) => [f.id.slice(5), Math.max(0, Math.min(99, Math.floor(+f.value) || 0))]) as [string, number][]), named.value());
    const go = (how: string) => async () => {
      const list = items(), pages = IO.standeePages(list, paper.value);
      closeModal();
      if (how === "png") {
        const ok = await IO.savePages(pages, "creature-standees"); // the sheets go on the table, so their names carry neither the map name nor the level name
        toast(ok ? "Saved " + pages.length + (pages.length === 1 ? " page." : " pages.") : ok === null ? "Save cancelled." : "Downloads are not available in this view. Use Print instead.", ok === false ? "error" : undefined);
      } else IO.printPages(pages, paper.value).catch((e: Error) => toast("Could not print: " + e.message, "error"));
    };
    const printBtn = h("button", { class: "btn primary", type: "button", id: "sb-print", text: "Print", "data-autofocus": true, onclick: go("print") }), pngBtn = h("button", { class: "btn", type: "button", id: "sb-png", text: "Save pages as PNG", onclick: go("png") });
    // The creatures the DM named, each with what players see for it, so "I hit Goblin 6" can be found on the DM's map.
    const own = [...publicNumbers(L)].filter(([o, n]) => o.props.label.trim() && o.props.label !== playersSee(o, n)).map(([o]) => ({ o, seen: h("dd") }));
    /** Its name, and the square where it stands when another one in the list has that name too. */
    const called = (o: MapObject) => { const name = o.props.label.trim(); return own.filter((q) => q.o.props.label.trim() === name).length > 1 ? name + ", square\u00a0" + Math.floor(o.x) + ",\u00a0" + Math.floor(o.y) : name; };
    const refresh = () => {
      const numbers = publicNumbers(L, named.value()); for (const { o, seen } of own) seen.textContent = playersSee(o, numbers.get(o));
      const list = items(), pages = IO.standeeLayout(list, paper.value).length;
      out.textContent = list.length ? list.length + (list.length === 1 ? " standee" : " standees") + " on " + pages + (pages === 1 ? " page." : " pages.") : "Nothing to print: every count is zero.";
      printBtn.disabled = pngBtn.disabled = !list.length;
    };
    inputs.forEach((f) => { f.oninput = refresh; }); paper.onchange = refresh; named.pick.addEventListener("change", refresh);
    if (none) printBtn.disabled = pngBtn.disabled = true; else refresh();
    openModal([
      h("h1", { text: "Print creature\u00a0standees" }),
      h("p", { text: none ? "There are no creatures on this level. Place some from the Creatures row of the object picker, then open this\u00a0again." : "Each creature becomes a paper standee. Cut it out along the solid lines, fold it along the dashed lines, and glue the two base tabs together. A label such as Goblin\u00a03 puts its number on the tabs. A creature you named gets the number a Player copy shows, or none, as you choose. A creature with no label gets a free\u00a0number." }),
      none ? null : h("div", { class: "name-row" }, fields, h("label", { for: "sb-paper" }, "Paper", paper)),
      none ? null : h("div", { class: "name-row" }, named.label),
      own.length ? [h("p", { class: "hint", text: "Creatures you named, and what players\u00a0see:" }), h("dl", { class: "keys", id: "sb-pairs" }, own.map(({ o, seen }) => h("div", {}, h("dt", { text: called(o) }), seen)))] : null,
      none ? null : out,
      none ? null : h("p", { class: "hint", text: "Print these again if you add, remove or rename creatures. Their numbers can\u00a0change." }),
      h("p", { class: "hint", text: "Print at 100% (actual size). One square is one\u00a0inch." }),
      h("div", { class: "foot" }, btn("Cancel", closeModal), pngBtn, printBtn),
    ]);
  }
  function openMatSheet() {
    IO.clearPrintPages(); // A cancelled print may never have fired afterprint.
    const map = S().map, paper = h("select", { id: "mat-paper" },
      h("option", { value: "letter", text: "Letter (8.5 × 11 in)" }), h("option", { value: "a4", text: "A4" }));
    const player = h("input", { type: "checkbox", id: "mat-player" });
    const total = h("p", { id: "mat-total", "aria-live": "polite" });
    const copy = h("p", { id: "mat-copy", class: "copy-line", "aria-live": "polite" });
    const inputs = map.levels.map(() => h("input", { type: "checkbox", checked: true }));
    const counts = inputs.map(() => h("small"));
    const rows = map.levels.map((l, i) => h("label", { class: "mat-level" }, inputs[i],
      h("span", {}, h("strong", { text: l.name }), counts[i])));
    let pageCounts: number[] = [];
    const refresh = () => {
      pageCounts = map.levels.map((l) => IO.matLayout(IO.matLevel(l, player.checked), paper.value).count);
      pageCounts.forEach((count, i) => {
        const l = map.levels[i];
        const cols = l.width === 1 ? "1 column (A)" : l.width + " columns (A to " + IO.colName(l.width - 1) + ")";
        counts[i].textContent = cols + " by " + l.height + (l.height === 1 ? " row" : " rows") + " · " + pages(count).replace(" ", "\u00a0");
      });
      sum();
    };
    const pages = (n: number) => n + (n === 1 ? " page" : " pages");
    const selected = () => inputs.map((_, i) => i).filter((i) => inputs[i].checked);
    const sum = () => {
      const n = selected().reduce((a, i) => a + pageCounts[i], 0);
      total.textContent = !n ? "Choose a level to print." : pages(n) + (n > 24
        ? ". Print handles up to 24 pages. Save the pages as PNG to print from another program, or tick fewer levels."
        : n >= 12 ? ". This is a large packet. Tick fewer levels for a shorter print run." : " selected.");
      print.disabled = !n || n > 24; png.disabled = !n;
      // Only a lone wall needs saying: the hint above already says what a Player copy leaves off.
      const lone = player.checked ? selected().reduce((a, i) => a + loneSecrets(map.levels[i]), 0) : 0;
      copy.hidden = !lone; if (lone) showCopy(copy, true, true, lone); else copy.textContent = "";
    };
    const go = async (download: boolean) => {
      const dialog = total.closest(".mat-dialog");
      if (!dialog || dialog.hasAttribute("data-drawing")) return;
      const list = selected().map((i) => ({ i, s: IO.matPages(map, i, player.checked, paper.value) }));
      const n = list.reduce((a, { s }) => a + s.count, 0);
      if (!n || (!download && n > 24)) return;
      const base = IO.fileName(map).replace(".battlemap.json", "") + "-mat";
      dialog.setAttribute("data-drawing", "");
      for (const field of dialog.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>("input, select, button")) field.disabled = true;
      let drawn = 0;
      const draw = async (s: ReturnType<typeof IO.matPages>, j: number) => {
        total.textContent = "Drawing page " + (++drawn) + " of " + n;
        // Yield to the browser between pages, including before the first print canvas.
        await new Promise((resolve) => setTimeout(resolve, 20));
        return s.draw(j);
      };
      try {
        if (!download) {
          const canvases: HTMLCanvasElement[] = [];
          try {
            for (const { s } of list) for (let j = 0; j < s.count; j++) canvases.push(await draw(s, j));
            await IO.printPages(canvases, paper.value);
          } finally { for (const cv of canvases) cv.width = 0; }
          return;
        }
        let offset = 0;
        for (const { s, i } of list) {
          const name = player.checked ? "handout-mat-level-" + (i + 1) : base;
          for (let j = 0; j < s.count; j += 3) {
            // Give the browser time to start downloads before sending another group.
            if (offset + j > 0) await new Promise((resolve) => setTimeout(resolve, 500));
            const batch: HTMLCanvasElement[] = [];
            try {
              for (let k = j; k < Math.min(j + 3, s.count); k++) batch.push(await draw(s, k));
              const ok = await IO.savePages(batch, name, (player.checked ? 0 : offset) + j + 1);
              if (!ok) { toast(ok === null ? "Save cancelled." : "The browser could not save this batch of pages.", "error"); return; }
            } finally { for (const cv of batch) cv.width = 0; }
          }
          offset += s.count;
        }
        toast("Saved " + pages(n) + ".");
      } catch (e) { toast("Could not finish the mat sheet: " + (e as Error).message, "error"); }
      finally { dialog.removeAttribute("data-drawing"); closeModal(); }
    };
    const print = h("button", { id: "mat-print", type: "button", class: "btn primary", text: "Print", onclick: () => go(false) });
    const png = h("button", { id: "mat-png", type: "button", class: "btn", text: "Save pages as PNG", onclick: () => go(true) });
    inputs.forEach((input) => { input.onchange = sum; }); paper.onchange = player.onchange = refresh;
    refresh();
    openModal([h("h1", {}, "Print mat sheet ", h("span", { class: "beta", text: "Beta" })),
      h("p", { text: "Copy the grid onto your mat square by square. Large levels print in\u00a0sections." }),
      h("fieldset", { class: "mat-levels" }, h("legend", { text: "Levels to print" }), rows),
      h("div", { class: "name-row" }, h("label", { for: "mat-paper" }, "Paper", paper),
        h("label", { class: "check", for: "mat-player" }, player, "Player copy")),
      h("p", { class: "hint", text: "On a Player copy, a secret door prints as plain wall, or in a fence as more fence. At an open drop with nothing drawn beside it, it is left off. Hidden traps, DM markers, labels, notes, map names and level names stay off the sheet. So do pieces that lie hidden under others, and some resized pieces that are partly covered. Both copies leave creatures\u00a0off." }),
      total, h("p", { class: "hint", text: "Print at 100% (actual size). This sheet is not to\u00a0scale." }),
      h("div", { class: "foot" }, copy, btn("Cancel", closeModal), png, print)], null, "mat-dialog");
  }
  /** What a window says when the browser refuses a copy from it. It stands inside the window, because the message at the bottom lies under it, and
      a touch screen has no Ctrl key. The line is a live region, so it is in the window, empty, before there are words for it. */
  function refusedNote() {
    const el = h("div", { class: "copy-refused", "aria-live": "polite", style: "color:var(--brass)" });
    const clear = () => { el.textContent = ""; el.style.padding = ""; };
    const say = () => {
      el.textContent = window.matchMedia("(pointer: coarse)").matches ? "Selected for you: hold a finger on the selected text, then choose\u00a0Copy." : "Selected for you: press Ctrl+C to\u00a0copy.";
      el.style.padding = "8px 0 0"; el.scrollIntoView({ block: "nearest" });
    };
    return { el, say, clear };
  }
  /** Write a text only where it changes: WebKit drops the click of a press when the text under it is written again, also the same text. */
  const say = (el: HTMLElement, text: string) => { if (el.textContent !== text) el.textContent = text; };
  /** Counts the clicks on the copy buttons of the windows. The browser can answer two copies in either order, and only the answer to the last click counts. */
  let copyClicks = 0;
  /** The button of a window that copies. For two seconds after a copy it reads "Copied": on a phone the message at the bottom lies under the window.
      what: what the button offers now. When that changes, "Copied" goes. */
  function copyButton(go: HTMLButtonElement, what: () => string) {
    let done: { what: string; timer: ReturnType<typeof setTimeout> } | null = null, words = "";
    const forget = () => { if (done) clearTimeout(done.timer); done = null; };
    /** own: the button's own words, when they change. */
    function label(own = words) {
      words = own;
      if (done && done.what !== what()) forget();
      say(go, done ? "Copied" : words);
      if (!done) go.style.minWidth = "";
    }
    /** ok and refused run only for the answer to the last click. */
    async function copy(text: string, ok: () => void, refused: () => void) {
      const mine = ++copyClicks, from = what();
      try { await platform.clipboard.writeText(text); }
      catch (e) { if (mine === copyClicks) { forget(); label(); refused(); } return; }
      copyRefused = false; // also after an older click: the system clipboard has been written
      if (mine !== copyClicks) return;
      ok();
      if (!go.isConnected || what() !== from) return;
      if (!done) go.style.minWidth = go.getBoundingClientRect().width + "px"; // the shorter word does not make the button jump
      forget();
      done = { what: from, timer: setTimeout(() => { done = null; label(); }, 2000) };
      label();
    }
    return { label, copy, forget };
  }
  /** Fallback when the browser will not download: show the JSON to copy. */
  function openTextDump(title: string, message: string, text: string) {
    const area = h("textarea", { class: "dump", id: "dump-text", readOnly: true, value: text, "aria-label": "The text to copy" });
    const refused = refusedNote();
    const news = h("div", { class: "share-news", "aria-live": "polite" }); // out of sight: the message at the bottom lies behind the window, where a screen reader does not reach
    const go = h("button", { class: "btn primary", type: "button", "data-autofocus": true }), button = copyButton(go, () => text);
    button.label("Copy JSON");
    go.onclick = () => button.copy(text, () => { refused.clear(); toast("Copied. Paste it into a .json file."); news.append("The text is copied. "); }, () => {
      if (!area.isConnected) { toast("The text was not copied."); return; }
      area.focus(); area.select(); refused.say();
    });
    openModal([h("h1", { text: title }), h("p", { text: message }), area, refused.el, news, h("div", { class: "foot" }, btn("Close", closeModal), go)], button.forget);
  }
  /** Work out what the Share dialog can honestly offer for the open map. */
  function shareCase(): ShareCase {
    const map = S().map;
    if (!map.seed) return { kind: "hand" };
    const gen = lastGen(map), mem = gen && gen.settingId === map.settingId && gen.seed === map.seed ? gen : null;
    let params = null, exact = false;
    if (mem && Generators.linkReproduces(mem, map)) { params = mem; exact = true; }
    else { params = Generators.recoverLink(map); exact = !!params; }
    if (!params && mem) params = mem;
    const hash = params ? Generators.encodeLink(params) : null;
    if (hash && exact) return { kind: "exact", hash };
    if (hash) return { kind: "edited", hash };
    return { kind: "edited", hash: null };
  }
  /** The last two words stay together, so that no line holds one word alone. */
  const tie = (text: string) => text.replace(/ (\S+)$/, "\u00a0$1");
  /** What to do instead of a link for players. Never the file: it holds everything they must not see. */
  const PICTURE_INSTEAD = " Send a picture of the level instead: choose Image below, then tick Player\u00a0copy.";
  /** The link for players: the level on screen as linkPlayerCopy makes it, and nothing else ever. lone and hidden are what the window says about that
      copy: the secret doors that show as a lone piece of wall, and the pieces that are left out because they lie under others. */
  async function playersLink(url: string, map: GridMap, at: number): Promise<{ offer: LinkOffer; lone: number; hidden: number }> {
    const no = (why: string) => ({ offer: { state: "no" as const, why: why + PICTURE_INSTEAD }, lone: 0, hidden: 0 });
    if (!mapLinksSupported()) return no("This browser cannot make map links.");
    try {
      const copy = linkPlayerCopy(map, at), L = map.levels[at];
      const lone = loneSecrets(L), hidden = coveredPieces(playerView(L, { creatures: false })).length;
      const made = await encodeMapLink(copy);
      if (!made.ok && !/too large/.test(made.reason)) return no("This level cannot go in a link: " + made.reason + ".");
      const link = made.ok ? url + "#" + made.text : "";
      if (!made.ok || link.length > MAP_LINK_MAX_CHARS) return no("This level is too large for a link.");
      return { offer: { state: "ready", link }, lone, hidden };
    } catch (e) { return no((e as Error).message); }
  }
  /** The link for another game master: the whole map. original: the short link to the generated layout of an edited map, offered when no link can carry the edits. */
  async function wholeMapLink(url: string, map: GridMap, original: string): Promise<LinkOffer> {
    const without = (why: string, note: string): LinkOffer => (original ? { state: "ready", link: original, original: note } : { state: "no", why: why + " Save the file and send\u00a0it." });
    if (!mapLinksSupported()) return without("This browser cannot make map links.", "This browser cannot make map links. ");
    const made = await encodeMapLink(map); // never throws
    if (made.ok && url.length + 1 + made.text.length <= MAP_LINK_MAX_CHARS) return { state: "ready", link: url + "#" + made.text };
    if (made.ok || /too large/.test(made.reason)) return without("This map is too large for a link.", "This map is too large for a link with your edits. To share those, save the file and send it. ");
    return without("This map cannot go in a link: " + made.reason + ".", "Your edits cannot go in a link: " + made.reason + ". ");
  }
  function openShare() {
    const sc = shareCase(), base = platform.share.base(), map = S().map, at = Math.max(0, map.levels.indexOf(Editor.level()));
    const seedLink = sc.hash ? base.url + "#" + sc.hash : "";
    // A map link takes a moment to make, and a browser lets a page write to the clipboard only inside the click. So both are made now.
    let players: LinkOffer = { state: "making" }, whole: LinkOffer = sc.kind === "exact" ? { state: "ready", link: seedLink } : { state: "making" };
    let lone = 0, hidden = 0;
    let way: ShareWay | null = "players"; // null: the players' link cannot be made, and nothing else is chosen for the DM
    const secrets = " It shows secret doors, traps, labels and notes, so it is only for someone who may see\u00a0them."; // the link opens the DM's map: nothing on it is hidden
    // The row names the level that the link holds. The DM may be looking at another one: Bird's-eye has a picture of its own, and it can show an older map.
    const which = map.levels.length > 1 ? "Only this level: “" + shortName(map.levels[at].name) + "” (level\u00a0" + (at + 1) + "\u00a0of\u00a0" + map.levels.length + "), as your players may see it." : "Your map, as your players may see it.";
    const PLAYERS_TEXT = tie(which + " Left out: secret doors, hidden traps, DM markers, labels, notes, creatures, the names of the map and the level, and pieces that lie hidden under other pieces.");
    const WHOLE_TEXT = "Anyone who opens this link gets this exact map. It carries every level and every edit." + secrets;
    // The short link carries no name, so what opens has the name the generator gives. New map's own "Untitled map" is not a name anyone chose.
    const linkName = sc.kind === "exact" ? getSetting(map.settingId).name + " " + map.seed : "";
    const renamed = !!linkName && map.name !== linkName && map.name !== "Untitled map";
    const SHORT_TEXT = renamed ? tie("Anyone who opens this link gets this map, with every level and every edit. The link does not carry the name of your map: it opens as “" + linkName + "”.") + secrets : WHOLE_TEXT;
    const ORIGINAL_TEXT = "Opens the layout as it was generated. Your edits are not included. It shows secret doors, traps and labels, so send it only to someone who may see\u00a0them.";
    const field = h("textarea", { class: "share-link", id: "share-link", readOnly: true, placeholder: "Making the link…", "aria-label": "Share link" });
    field.onfocus = () => field.select();
    const go = h("button", { class: "btn primary", type: "button" }), button = copyButton(go, () => way + " " + field.value); // another row or another link takes "Copied" back
    const copy = (link: string, forWhom: string) => button.copy(link, () => { // forWhom: the row at the moment of the click, because another row can be chosen before the browser answers
      toast("Link copied for " + forWhom + ".");
      refused.clear();
      news.append("Link copied for " + forWhom + ". "); // the message at the bottom lies behind the window, where a screen reader does not reach
    }, () => { // the refusal can come late: only the link that was to be copied may be selected, and only while it is on screen
      if (!field.isConnected || linkBox.hidden || field.value !== link) { toast("The link was not copied."); return; }
      field.focus(); field.select(); refused.say();
    });
    const row = (id: ShareWay, name: string, text: string) => {
      const radio = h("input", { type: "radio", name: "share-way", value: id, id: "share-" + id + "-way", checked: id === way, "data-autofocus": id === way });
      radio.onchange = () => { way = id; sync(); };
      radio.onkeydown = (ev) => { if (ev.key === "Enter") { ev.preventDefault(); if (!ev.repeat) go.click(); } }; // a button that is disabled ignores this
      const title = h("b", { text: name }), size = h("small", { class: "share-size" }), about = h("small", { text }), words = h("span", {}, title, size, about);
      return { id, radio, title, size, about, words, el: h("label", { class: "share-way", for: "share-" + id + "-way", "data-way": id }, radio, words) };
    };
    const forPlayers = row("players", "Link for players", PLAYERS_TEXT), forDm = row("link", "Link for another game master", WHOLE_TEXT);
    const rows = [forPlayers, forDm,
      row("file", "File (.json)", tie("Saves the whole map, with every level and every edit, as a .battlemap.json file. Send it by email or chat. The other person opens it in Five Foot Step with File, then Open, or by dropping it on the map. It keeps secret doors and DM notes, so send it only to someone who may see them.")),
      row("image", "Image (.png)", tie("A picture of one level, for a virtual tabletop, a handout or a chat. It cannot be edited. In the next step, tick Player copy to leave out secret doors, hidden traps, DM markers, labels, notes and creatures."))];
    const hiddenLine = h("small", { class: "share-hidden" }), loneLine = h("small", { class: "share-lone" });
    // The link carries the setting, which gives the map its look, and the editor that opens it names the setting in its top bar. So the players see it.
    const settingLine = h("small", { class: "share-setting", text: tie("Players also see the setting: " + getSetting(map.settingId).name + ".") });
    forPlayers.words.append(hiddenLine, loneLine, settingLine);
    const long = h("small", { class: "share-long" }); // moves into the chosen row, so that a short window shows it above its buttons
    const news = h("div", { class: "share-news", "aria-live": "polite" }); // out of sight: what a screen reader is told when a link is ready or cannot be made
    const publicNote = base.publicSite ? h("p", { class: "hint", text: "This link opens the public Five Foot Step site, not the copy of the editor you are using\u00a0now." }) : null;
    const refused = refusedNote();
    const linkBox = h("div", { class: "share-linkbox" }, field, refused.el, publicNote);
    const body = h("div", { id: "share-body", "data-case": sc.kind }, h("div", { class: "share-ways", role: "radiogroup", "aria-label": "How to share" }, rows.map((r) => r.el)), linkBox, news);
    /** Tell a screen reader about a link that has just been made or refused. */
    function tell(id: ShareWay, name: string, offer: LinkOffer) {
      if (offer.state === "making") return;
      news.append(offer.state === "no" ? name + " cannot be made. " + offer.why + " " : name + " is ready. " + (way === id && !long.hidden ? long.textContent + " " : "")); // bare text, so that no style on p or span can undo the one hidden line
    }
    function sync() {
      for (const [r, offer] of [[forPlayers, players], [forDm, whole]] as const) {
        if (offer.state === "no" && way === r.id) way = null;
        const held = document.activeElement === r.radio;
        r.radio.disabled = offer.state === "no";
        if (offer.state === "no") { r.radio.checked = false; if (held) (rows.find((o) => !o.radio.disabled) || rows[2]).radio.focus(); } // the keyboard goes on to the next row, and chooses nothing
        r.el.classList.toggle("off", offer.state === "no");
        say(r.size, offer.state === "ready" ? " (about\u00a0" + offer.link.length.toLocaleString("en-US") + "\u00a0characters)" : offer.state === "making" ? " (making the\u00a0link…)" : "");
      }
      const original = whole.state === "ready" && whole.original !== undefined;
      say(forPlayers.about, players.state === "no" ? tie(players.why) : PLAYERS_TEXT);
      say(forDm.title, original ? "Link to the original layout" : "Link for another game master");
      say(forDm.about, whole.state === "no" ? tie(whole.why) : whole.state === "ready" && original ? whole.original + ORIGINAL_TEXT : SHORT_TEXT);
      // The size is named because the core also leaves out a few pieces of an odd size that lie under nothing: see coverage() in map-link.ts.
      say(hiddenLine, hidden === 1 ? "Also left out: 1 piece, because it lies under another or has an unusual\u00a0size." : hidden ? "Also left out: " + hidden + " pieces, because they lie under others or have an unusual\u00a0size." : "");
      hiddenLine.hidden = !hidden || players.state !== "ready";
      if (lone && !loneLine.hasChildNodes()) showCopy(loneLine, true, true, lone); // the words of Export picture, for the same thing
      loneLine.hidden = !lone || players.state !== "ready";
      settingLine.hidden = players.state === "no"; // no link, so the players see nothing
      for (const r of rows) r.el.classList.toggle("on", r.id === way);
      const offer = way === "players" ? players : way === "link" ? whole : null, link = offer && offer.state === "ready" ? offer.link : "";
      linkBox.hidden = !offer;
      if (field.value !== link) { field.value = link; refused.clear(); if (document.activeElement === field) field.select(); }
      const warning = link.length <= MAP_LINK_WARN_CHARS ? "" : "This link is " + link.length.toLocaleString("en-US") + " characters long. Some chat apps cannot send that in one message. If it arrives broken, send " + (way === "players" ? "a Player copy picture" : "the file") + "\u00a0instead.";
      const appears = !!warning && long.textContent !== warning;
      long.hidden = !warning; say(long, warning);
      const home = (way === "players" ? forPlayers : forDm).words;
      if (warning && long.parentElement !== home) home.append(long);
      if (appears && long.isConnected) long.scrollIntoView({ block: "nearest" }); // nothing moves when it is in view already
      if (publicNote) publicNote.hidden = !link;
      go.id = offer ? "share-copy" : "share-go";
      button.label(offer ? "Copy link" : way === "file" ? "Save file" : way === "image" ? "Export picture…" : "Choose a way");
      go.disabled = !way || (!!offer && !link);
      go.onclick = offer ? () => copy(link, way === "players" ? "players" : "another game master") : way === "file" ? () => { closeModal(); IO.save(); } : way === "image" ? () => openExport(false) : null;
      body.dataset.hasLink = players.state !== "no" || whole.state !== "no" ? "yes" : "no";
    }
    sync();
    openModal([h("h1", { text: "Share this map" }), body, h("div", { class: "foot" }, btn("Close", closeModal), go)], () => { sharedMap = null; button.forget(); }, "share");
    sharedMap = map;
    const open = whileOpen()!;
    // After a moment, so that the window is on screen first: a large map takes a while. A link that is ready after the window was closed changes nothing.
    setTimeout(async () => {
      if (!open()) return;
      const made = await playersLink(base.url, map, at); await released();
      if (!open()) return;
      ({ offer: players, lone, hidden } = made); sync(); tell("players", "The link for players", players);
      if (whole.state !== "making") return;
      await new Promise((resolve) => setTimeout(resolve, 20)); // let the first link show before the next one is made
      if (!open()) return;
      const other = await wholeMapLink(base.url, map, seedLink); await released();
      if (!open()) return;
      whole = other; sync(); tell("link", whole.state === "ready" && whole.original !== undefined ? "The link to the original layout" : "The link for another game master", whole);
    }, 30);
  }
  function openImage(title: string, message: string, url: string) {
    openModal([h("h1", { text: title }), h("p", { text: message }), h("img", { src: url, alt: "Exported map", style: "max-width:100%;border:1px solid var(--line)" }), h("div", { class: "foot" }, h("button", { class: "btn primary", type: "button", text: "Close", "data-autofocus": true, onclick: closeModal }))]);
  }
  /** Ask before something happens. loses: the answer yes loses work, so Cancel is the emphasised button and the keyboard starts on it: a held Enter cannot accept the loss.
      onNo runs after any other way out, unless another dialog has taken this one's place.
      Gives back what closes this question while it is still on screen. It leaves every other window alone. */
  function confirmBox(title: string, message: string, yes: string, onYes: () => void, loses?: boolean, onNo?: () => void): () => void {
    let said = false;
    const go = btn(yes, () => { said = true; closeModal(); onYes(); }, loses ? null : "primary"), cancel = btn("Cancel", closeModal, loses ? "primary" : null);
    (loses ? cancel : go).setAttribute("data-autofocus", "true");
    const box = openModal([h("h1", { text: title }), h("p", { text: message }), h("div", { class: "foot" }, cancel, go)], onNo && (() => { if (!said) setTimeout(() => { if (!modalOpen()) onNo(); }, 0); }), loses ? "loses" : "");
    return () => { if (box && box.isConnected) closeModal(); };
  }
  /** Ask before something replaces a map the browser could not keep. The editor cannot know what is in the DM's files, so the text says what is lost if it is not in one. */
  function askToReplace(what: string, yes: string, onYes: () => void) {
    return confirmBox("Go on without keeping your\u00a0map?", what + " replaces the map you have open, and this browser could not keep a copy of yours. You lose anything you have not saved to a file. To keep it, choose Cancel, save your map, then try\u00a0again.", yes, () => { IO.letGo(); onYes(); }, true);
  }

  /* ---------------- first person ---------------- */
  /* 3D view: the three.js viewer (the built Bird's-eye page, birdseye/) shown inside the map area, or in its own tab.
     The map goes over through localStorage, which both pages share because they are on the same site.
     The viewer is a separate page, so this file still loads no library and makes no requests itself. */
  const VIEWER_3D = "birdseye/index.html";
  let view3d: View3D | null = null;
  let leaving: Window | null = null; // the frame that is playing its way back to the map; the wheel can still move the map under it
  for (const type of ["keydown", "pointerdown"]) window.addEventListener(type, (ev) => {
    if (!view3d) return;
    const fly = (ev.target as Partial<Element>).closest?.("#btnFly3d");
    // A keyboard activation toggles via click. Space after a mouse click pans instead, so it still sends stop.
    if (fly && (type === "pointerdown" || (ev as KeyboardEvent).key === "Enter" || ((ev as KeyboardEvent).key === " " && ev.target !== mouseBtn))) return;
    send3d({ type: "gridwalk:stop" });
  }, true);
  const levelIds = () => S().map.levels.map((l) => l.id);
  const levelNames = () => JSON.stringify(S().map.levels.map((l) => l.name));
  /** One entry per creature type with its 128 px picture and billboard dimensions. Omit the creature field when the map has none. */
  function creaturesHandoff(map: GridMap) {
    let out: Record<string, CreatureHandoff> | null = null;
    for (const L of map.levels) for (const o of L.objects) {
      const e = CATALOG_BY_ID[o.typeId];
      if (e && e.creature && !(out && out[o.typeId])) (out || (out = {}))[o.typeId] = { picture: Raycaster.spriteCanvas(o.typeId, 128).toDataURL(), w: e.sprite3d.w, height: e.sprite3d.height, lift: e.sprite3d.lift || 0 };
    }
    return out;
  }
  // The open viewer has its own snapshot. Once editing resumes, give its optional storage
  // back before autosave, even if a large paste grows the map beyond the original reserve.
  let checkStoredPlayer = true, editorMap: GridMap | null = null;
  function retirePlayerCopy() {
    if (!checkStoredPlayer) return;
    try {
      const hand: { player?: unknown } | null = JSON.parse(platform.birdseye.handoff.read() as string);
      if (hand && "player" in hand) {
        delete hand.player;
        platform.birdseye.handoff.write(JSON.stringify(hand));
      }
      checkStoredPlayer = false;
    } catch (e) { /* storage may be unavailable */ }
  }
  platform.birdseye.handoff.onChangedElsewhere(() => { checkStoredPlayer = true; });
  function handoff3d() {
    if (!platform.birdseye.canOpenViewer()) { toast("The 3D view works on the website, where the viewer sits next to the editor. Save this map, then load it in the 3D view there."); return false; }
    settleArrival(); // the map goes to the walker's level first, unless that would disturb something
    const st = S(), walker = arrival ? levelIds().indexOf(arrival.id) : -1; // while the map waits, the view opens on the walker's level all the same
    try {
      const payload: Handoff3d = { at: Date.now(), level: walker < 0 ? st.levelIndex : walker, json: IO.toJSON(st.map) }, cr = creaturesHandoff(st.map);
      if (cr) payload.creatures = cr;
      payload.player = IO.toJSON({ ...st.map, levels: st.map.levels.map((level) => withoutCovered(playerView(level, { creatures: false }))) });
      payload.playerRule = 2; // says that the copy leaves out the hidden pieces: the Photo refuses one without it (PLAYER_RULE in src/birdseye/photo.ts)
      try {
        const hand = JSON.stringify(payload), saved = platform.autosave.read();
        // Probe the real store atomically. Legal trailing JSON whitespace reserves the next autosave
        // plus 512 Ki characters (10% of Chromium's localStorage allowance), then gives that space back.
        const reserve = 512 * 1024 + Math.max(0, payload.json.length - (saved ? saved.length : 0));
        platform.birdseye.handoff.write(hand + " ".repeat(reserve));
        platform.birdseye.handoff.write(hand);
      } catch (e) {
        // If the ordinary hand-over cannot fit, leave the space for autosave.
        delete payload.player;
        platform.birdseye.handoff.write(JSON.stringify(payload));
        delete payload.at;
        payload.player = null;
        platform.birdseye.handoff.write(JSON.stringify(payload));
      }
      checkStoredPlayer = true;
      return true;
    }
    catch (e) { toast("This map is too large to hand over directly. Save it, then use Load map JSON in the 3D view."); return false; }
  }
  /** The viewer's address. It starts in the level layout this browser keeps (levels3dPref), so no message is needed on load.
      A first open also gets &lift=ox,oy,zoom (where the map sits on screen), so the viewer can rise from the plan the DM is looking at. */
  const viewerUrl = (embed: boolean, view?: false | EditorState["view"]) => VIEWER_3D + "?from=editor" + (embed ? "&embed=1&t=" + Date.now() : "") + (levels3dPref() === "side" ? "&levels=side" : "") + (view ? "&lift=" + [view.ox, view.oy, view.zoom] : "");
  function open3d() { // also refreshes the view when it is already open
    if (S().mode === "fp") Raycaster.exit();
    if (!handoff3d()) return;
    const src = viewerUrl(true, !view3d && S().view);
    if (view3d) { view3d.box.classList.remove("lift"); view3d.frame.src = src; view3d.levelId = S().levelId; view3d.ids = levelIds(); view3d.names = levelNames(); renderMapBar(); toast("3D view refreshed from the map."); return; }
    // The bar on the map holds what the old bar at the bottom of this view did: Refresh and New tab (renderBirdBar), and the
    // Map button and Esc go back to the map. The page itself draws no bar here (?embed=1).
    const frame = h("iframe", { class: "view3d-frame", title: "3D view of this map", src });
    const box = h("div", { class: "view3d lift" }, frame); // "lift": see-through, so the map stays in view while the viewer loads
    view3d = { box, frame, map: S().map, levelId: S().levelId, ids: levelIds(), names: levelNames(), choices: 0 }; arrival = null; // ids, names: of the levels the page was handed, in order
    // A message sent while the page reloads (Refresh) is lost, so say the layout and level again once it has loaded.
    frame.addEventListener("load", () => { if (view3d && view3d.frame === frame) { view3d.choices = 0; send3d({ type: "gridwalk:levels", layout: levels3dPref() }); const at = arrival ? arrival.id : S().levelId; if (view3d.ids.includes(at)) sendLevel(at); } }); // the page that has loaded counts from nothing
    $("stage").append(box);
    renderTopbar();
    // Only while this frame is still the open view: Map within 50 ms would otherwise hand the keyboard to the leaving frame.
    // It waits for the page itself: until then the keyboard stays in the editor, so Esc still goes back to the map.
    const start = document.activeElement, hand = () => {
      if (!view3d || view3d.frame !== frame) return;
      const page = frame.contentDocument, at = document.activeElement;
      if (!page || page.URL === "about:blank") { setTimeout(hand, 50); return; }
      holdEarlyKeys(frame.contentWindow!);
      if (at === start || at === document.body || at === $("cv")) try { frame.focus(); } catch (e) { /* optional */ }
    };
    setTimeout(hand, 50);
  }
  /** Until the 3D code runs in the frame, nothing there holds Ctrl+S, Ctrl+O and Backspace back from the browser, so the editor does. Then src/birdseye/input.ts does. */
  function holdEarlyKeys(win: Window) {
    win.addEventListener("keydown", (ev) => {
      if (win.early?.message === null) return; // the 3D code has taken over (takeMessages in src/birdseye/page.ts)
      if (ev.key === "Backspace") ev.preventDefault(); else fileKey(ev);
    }, true);
  }
  /** Back to the map at once. Unless `now` or Reduce motion, the viewer plays its rise backwards for about half a second in a
      frame that ignores the mouse; the first press or key removes it. */
  function close3d(now?: number | boolean) {
    if (!view3d) return;
    settleArrival(); arrival = null; // the map that shows again is on the walker's level, unless that would disturb something
    const b = view3d.box, win = view3d.frame.contentWindow, gone = () => { b.remove(); if (leaving === win) leaving = null; for (const t of ["pointerdown", "keydown"]) window.removeEventListener(t, gone, true); };
    if (now || reduceMotionOn()) gone();
    else {
      send3d({ type: "gridwalk:leave", view: S().view }); leaving = win;
      b.className = "view3d-out"; setTimeout(gone, 550);
      for (const t of ["pointerdown", "keydown"]) addEventListener(t, gone, { capture: true, once: true });
    }
    view3d = null; renderTopbar(); renderStatus(); focusMap();
  }
  function open3dTab() {
    if (!handoff3d()) return;
    const opened = platform.birdseye.openWindow(viewerUrl(false), "fivefootstep3d");
    if (!opened) toast("The browser blocked the new tab. Allow pop-ups for this site and try again.");
  }
  /** Tells the viewer in the frame what the bar chose. Only that frame, on this site, gets it; the page checks the sender too. */
  function send3d(msg: Msg3d) {
    const win = view3d && view3d.frame.contentWindow;
    if (win && location.origin !== "null") win.postMessage(msg, location.origin);
  }
  /** Tells the page which level was chosen. The number counts the choices, and the page sends the last one it got back with each arrival (followWalker). */
  const sendLevel = (id: string) => send3d({ type: "gridwalk:level", id, n: ++view3d!.choices });
  /** A level that the walker arrived on, while the map waits to go there. from: the level that the map showed then, so a change since then drops the arrival. */
  let arrival: { id: string; from: string; map: GridMap } | null = null, arrivalTimer: ReturnType<typeof setTimeout> | undefined;
  /** The deleted level that the walker is on, for as long as the message about it stands. */
  let lost: string | null = null;
  /** The walker took the stairs in the 3D picture (src/birdseye/walk.ts), so the map goes to that level too. Only a level that the page was handed counts, and
      an arrival that left the page before the DM's last choice reached it is old news. It is no edit, so there is no undo step.
      The picture keeps a level that the map has since lost, so the walker can still climb to it. The map cannot follow there, and the game master is told. */
  function followWalker(id: unknown, choice: unknown) {
    if (typeof id !== "string" || !view3d!.ids.includes(id) || Number(choice) < view3d!.choices) return;
    lost = levelIds().includes(id) ? null : id;
    renderStatus(); // takes an earlier message about a deleted level away
    const snapshot = view3d!.ids;
    if (lost) toast("This level is deleted, and Refresh shows the map as it is\u00a0now.", "warn", () => lost === id && view3d?.ids === snapshot && !levelIds().includes(id));
    arrival = { id, from: S().levelId, map: S().map };
    settleArrival();
  }
  /** Whether going to another level now would change or lose something in use: a window names the level and saves it, a menu or list is open, the panel is
      drawn again, a field loses its text or takes it to another level, or a press is not over. */
  function inUse() {
    const a = document.activeElement;
    return modalOpen() || !!menuEl || pointerHeld || (!!a && (!!a.closest("#left") || /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)));
  }
  /** Takes the map to the walker's level as soon as nothing is in use. Until then it looks again every tenth of a second. */
  function settleArrival() {
    clearTimeout(arrivalTimer);
    const to = arrival; if (!to) return;
    const i = levelIds().indexOf(to.id);
    if (to.map !== S().map || to.from !== S().levelId || S().mode === "fp" || i < 0 || i === S().levelIndex) { arrival = null; return; }
    if (inUse()) { arrivalTimer = setTimeout(settleArrival, 100); return; }
    arrival = null;
    if (view3d) view3d.levelId = to.id; // renderBirdBar takes it as known, and does not send it back to the page as a new choice, which would move the walker
    following = true;
    try { Editor.setLevel(i); } finally { following = false; }
  }
  window.addEventListener("message", (ev) => {
    if (ev.origin !== location.origin || !ev.data) return;
    if (ev.data.type === "ffs-close-3d") close3d();
    else if (ev.data.type === "ffs-level" && view3d && view3d.map === S().map && ev.source === view3d.frame.contentWindow) followWalker(ev.data.id, ev.data.n);
    // Ctrl+S or Ctrl+O with the keyboard in the 3D picture (src/birdseye/input.ts). Only the open view's own frame may ask.
    else if (ev.data.type === "ffs-file-key" && view3d && !tvKeys && ev.source === view3d.frame.contentWindow && (ev.data.key === "s" || ev.data.key === "o")) runFileKey(ev.data.key);
  });
  /** The map holds the keyboard when nothing else needs it: Tab on it starts Walk, and the single-letter shortcuts read from it.
      A focus the page gives it shows no ring; the ring (stage class kbmap) shows only when Tab reached the map. */
  let tabNav = false, mapSilent = false, mouseBtn: HTMLElement | null = null;
  let following = false; // the map is going to the walker's level (followWalker), and the keyboard stays where it is: in the 3D picture
  function focusMap() {
    const cv = $("cv"); if (!cv || following || S().mode === "fp" || modalOpen()) return;
    mapSilent = true; try { cv.focus({ preventScroll: true }); } catch (e) { /* optional */ } mapSilent = false;
    $("stage").classList.remove("kbmap");
  }
  function goFirstPerson(cell?: CellPos | null) {
    const st = S();
    if (st.mode === "fp") { Raycaster.exit(); return; }
    close3d(1);
    const err = Editor.enterFirstPerson(cell);
    if (err) toast(err, "error");
  }

  /* ---------------- keyboard ---------------- */
  let pasteTimer: ReturnType<typeof setTimeout> | null = null;
  let tvKeys: TvKeys | null = null; // TV mode takes every key while it is open, in every view, so no shortcut can change the map under it
  /** The keys below that change the map, the selection, or how the map is shown. Bird's-eye covers the map and shows it as it was at the last Refresh, so there they
      do nothing. The buttons in the top bar still work, and so do the buttons, lists and boxes in the panel, by mouse and by key: the panel shows what they changed. */
  const MAP_KEYS = new Set(["r", "Delete", "Backspace", "0", "+", "=", "-", "_", "g", "h", "[", "]", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);
  /** Ctrl+S and Ctrl+O work on the map, in Walk, and while a field has the keyboard. In the start window Ctrl+O is its Load a file button. Otherwise an open
      window holds both back, so that the browser does not answer them. True when the key was one of them. */
  function fileKey(ev: KeyboardEvent): boolean {
    const lk = ev.key.toLowerCase();
    if (!(ev.ctrlKey || ev.metaKey) || (lk !== "s" && lk !== "o")) return false;
    ev.preventDefault();
    if (!ev.repeat) runFileKey(lk); // a key that is held down saves one file
    return true;
  }
  function runFileKey(key: "s" | "o") {
    if (modalOpen()) { if (key === "o") document.getElementById("new-load")?.click(); return; }
    Raycaster.releaseMouse(); // the browser may show a window of its own. If that took a captured mouse away, Walk would close, as after Esc
    if (key === "s") void IO.save(); else IO.pickFile();
  }
  /** Whether typing changes what this holds. A tick box or a button does not, and neither does a box that can only be read. */
  const takesText = (t: HTMLInputElement) => t.isContentEditable || (/^(INPUT|TEXTAREA)$/.test(t.tagName) && !t.readOnly && !/^(checkbox|radio|range|button|color|file)$/.test(t.type));
  /** Put copied text on the system clipboard. It begins inside the key press or the click, or Safari refuses it. */
  function putOut(text: string) { copyRefused = false; try { platform.clipboard.writeText(text).catch(() => { copyRefused = true; }); } catch (e) { copyRefused = true; /* the in-app clipboard still works */ } }
  function copyArea(cut: boolean) {
    const out = (did: string) => ({ text, say }: { text: string; say: string }) => { putOut(text); toast(did + say + (view3d ? ". Go back to the map to paste." : ". Ctrl+V pastes at the pointer.")); };
    if (cut) { Editor.area.cut(out("Cut ")); return; }
    const copied = Editor.area.copy();
    if (copied) out("Copied ")(copied);
  }
  /** A drag that changes the map is under way. It records its step when the button goes up, or has an open one, so a key that records a step now would save the half-done state.
      These keys, and Ctrl with D, X or V, wait until then. Undo, Redo and Esc call the drag off, and so does a tool key. */
  const DRAG_HELD = new Set(["r", "Delete", "Backspace", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);
  const midDrag = () => { const d = S().drag; return !!d && ["paint", "rect", "move", "rotate", "resize", "mark", "area", "scatter"].includes(d.type); };
  /** The browser refused the last Ctrl+C or Ctrl+X, and nothing has been copied in this page since: the system clipboard still holds what was on it before. */
  let copyRefused = false;
  /** Undo or Redo by key. held: the drop-down or tick box that has the keyboard, if one has. The step can draw the panel again, or move the keyboard to the
      map, so the same control gets it back. Where the step took the control away, the map gets it. */
  function undoByKey(redo: boolean, held: HTMLElement | null) {
    if (redo) Editor.redo(); else Editor.undo();
    if (!held) return;
    const again = document.getElementById(held.id);
    if (again?.offsetParent) again.focus({ preventScroll: true }); else focusMap();
  }
  function onKeyDown(ev: KeyboardEvent) {
    const st = S(), t = ev.target as HTMLElement | null, k = ev.key, lk = k.length === 1 ? k.toLowerCase() : k;
    const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    // A drop-down and a tick box hold no text that the browser could undo, so Undo and Redo work from them. Their other keys stay their own.
    const held = t && (t.tagName === "SELECT" || (t as HTMLInputElement).type === "checkbox") ? t : null, undoKey = lk === "z" || lk === "y";
    if (st.mode === "fp") { // the raycaster owns the keyboard while walking, except for Undo and Redo, whose buttons work there too
      if ((ev.ctrlKey || ev.metaKey) && (!typing || held) && undoKey) { ev.preventDefault(); undoByKey(lk === "y" || ev.shiftKey, held); }
      return;
    }
    if (modalOpen()) { if (k === "Escape") { closeModal(); ev.preventDefault(); } return; }
    if (ev.ctrlKey || ev.metaKey) {
      if (typing && !(held && undoKey)) return; // leave native undo and copy alone inside fields
      if (view3d && lk !== "c") { if (["z", "y", "d", "a", "x"].includes(lk)) ev.preventDefault(); return; } // the map is out of sight (below); a copy changes nothing and says so. Ctrl+V goes on to onPaste
      if (midDrag() && (lk === "d" || lk === "x" || lk === "v")) { ev.preventDefault(); return; }
      if (undoKey) { ev.preventDefault(); undoByKey(lk === "y" || ev.shiftKey, held); } else if (lk === "d") { ev.preventDefault(); Editor.duplicateSelection(); }
      else if (lk === "a") { ev.preventDefault(); Editor.selectAll(); }
      else if ((lk === "c" || lk === "x") && Editor.area.current()) { ev.preventDefault(); if (!ev.repeat) copyArea(lk === "x"); }
      else if (lk === "c" || lk === "x") {
        const json = Editor.copySelection(lk === "x");
        if (json) { ev.preventDefault(); putOut(json); const n = Editor.selIds().length; if (lk === "x") Editor.deleteSelection(); toast((lk === "x" ? "Cut " : "Copied ") + n + (n === 1 ? " object" : " objects") + (view3d ? ". Go back to the map to paste." : ". Ctrl+V pastes at the pointer.")); }
      } else if (lk === "v") { clearTimeout(pasteTimer!); pasteTimer = setTimeout(() => { if (Editor.paste()) toast("Pasted."); }, 60); } // the paste event normally gets there first
      return;
    }
    if (view3d && (t === $("btnFly3d") || t === $("btnPhoto3d")) && (k === "Enter" || (k === " " && !ev.defaultPrevented))) return;
    if (typing) { if (k === "Escape") t!.blur(); return; }
    if (k === "Alt") { st.altDown = true; Editor.invalidate(); ev.preventDefault(); return; }
    if (midDrag() && DRAG_HELD.has(lk)) { ev.preventDefault(); return; }
    if (view3d && (lk === "l" || lk === "o" || lk === "p")) { if (!ev.repeat && !ev.altKey && !ev.shiftKey) send3d({ type: "gridwalk:key", key: lk }); ev.preventDefault(); return; } // the 3D light pools, soft shadows and particles: the page reads these keys itself, but after Refresh or the level list the keyboard is on the editor, so pass them on. Alt and Shift with one do nothing
    const tool = TOOLS.find((x) => x.key.toLowerCase() === lk);
    if (tool) { pickTool(tool.id); ev.preventDefault(); return; } // in Bird's-eye a tool key goes back to the map, as a click on its card does
    if (view3d && MAP_KEYS.has(lk)) { ev.preventDefault(); return; } // held back from the browser too: in WebKit on Windows, Backspace would leave the page
    switch (lk) {
      case "r": if (!ev.repeat || st.tool !== "object" || st.objectMode === "one") Editor.rotate(); break; // a held R does not run through arrangements
      case "Delete": case "Backspace": Editor.deleteSelection(); break;
      case "Escape": if (ev.repeat) break; if (view3d) close3d(); else Editor.escape(); break; // a held Esc does one thing: its repeats would drop the selection
      case "Tab": if (view3d || t !== $("cv") || ev.shiftKey) return; if (!ev.repeat) goFirstPerson(); break; // on a button or field, Tab moves between controls; only the map starts Walk, and not one that Bird's-eye covers
      case "?": openHelp(); break;
      case "Enter": if (ev.repeat && t?.matches(".cat-head, .sub-head, #dressAgain, #mbAgain")) break; return; // one press, one fold or one arrangement: the heading or the button keeps the keyboard, so a held Enter would press it again and again
      // Space folds a library heading reached by keyboard, as Enter does. Anywhere else, or after a mouse click, it pans.
      case " ": if (t !== mouseBtn && t?.matches(".cat-head, .sub-head")) return; st.spaceDown = true; Editor.updateCursor(); break;
      case "0": Editor.fitView(); break;
      case "+": case "=": Editor.zoomBy(1.3); break;
      case "-": case "_": Editor.zoomBy(1 / 1.3); break;
      case "g": Editor.setOption("showGrid", !st.showGrid); break;
      case "l": Editor.setOption("showLight", !st.showLight); break;
      case "h": if (multiLevel()) Editor.setOption("showGhost", !st.showGhost); break; // one level: nothing to show, so no change
      case "[": case "]": { const size = st.tool === "object" && st.objectMode === "scatter" ? "scatterSize" : "brushSize"; Editor.setOption(size, clamp(st[size] + (lk === "]" ? 1 : -1), 1, 3)); break; }
      case "ArrowLeft": Editor.nudge(-1, 0); break;
      case "ArrowRight": Editor.nudge(1, 0); break;
      case "ArrowUp": Editor.nudge(0, -1); break;
      case "ArrowDown": Editor.nudge(0, 1); break;
      default: return;
    }
    ev.preventDefault();
  }
  function onKeyUp(ev: KeyboardEvent) {
    const st = S();
    if (ev.key === " ") { st.spaceDown = false; Editor.updateCursor(); }
    if (ev.key === "Alt") { st.altDown = false; Editor.invalidate(); ev.preventDefault(); }
  }
  /** Paste: objects or an area copied in any tab, or a whole map as JSON, which asks first. Other text pastes the objects copied here. */
  function onPaste(ev: ClipboardEvent) {
    const t = ev.target as HTMLElement | null, st = S();
    if (st.mode === "fp" || modalOpen() || midDrag() || (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA"))) return;
    clearTimeout(pasteTimer!);
    const text = ev.clipboardData ? ev.clipboardData.getData("text") : "";
    let data: (Partial<ClipboardPayload> & { kind?: unknown; prebuilts?: unknown; levels?: unknown; level?: unknown; name?: unknown }) | null = null; if (text && text.trim().startsWith("{")) { try { data = JSON.parse(text); } catch (e) { data = null; } }
    const isMap = !!data && !data.gridwalkClipboard && (Array.isArray(data.levels) || !!data.level);
    const isArea = !!data && !data.gridwalkClipboard && typeof data.kind === "string" && Array.isArray(data.prebuilts); // Editor.area.paste checks it properly
    // The objects copied here are never cleared, so a pasted map goes first. After a refused copy the pasted text is older than they are.
    const own = !!(st.clipboard || st.areaClip) && (!isMap || copyRefused);
    if (view3d && (own || isArea || (data && data.gridwalkClipboard))) { toast("Nothing was pasted. Go back to the map to paste."); return; } // objects would land on a map out of sight; a whole map still asks first
    const older = copyRefused && !!st.areaClip; // the system clipboard still holds what was copied before this area
    if (data && data.gridwalkClipboard && !older) { ev.preventDefault(); if (Editor.paste(data as ClipboardPayload)) toast("Pasted."); }
    else if (isArea && (data!.prebuilts as unknown[]).length > 1 && isLibraryText(text)) { ev.preventDefault(); addPrebuilts(prebuiltsKit, [{ name: null, text }]); } // the text of a prebuilts file. With one prebuilt it is the same text as a copied area, and lands on the map
    else if (isArea && !older) { ev.preventDefault(); if (Editor.area.paste(text)) toast("Pasted."); }
    else if (own) { ev.preventDefault(); if (Editor.paste()) toast("Pasted."); }
    else if (data && isMap) { ev.preventDefault(); const load = () => { IO.loadText(text, "the pasted JSON", "pasted"); };
      // Not while a wall is drawn or something is erased. It lands when the button goes up, and under the question it would be missing from the kept copy of the old map.
      if (st.drag?.type === "wall" || st.drag?.type === "erase") return;
      IO.whenSafe(() => confirmBox("Load the pasted map?", "The clipboard holds a map called “" + String(data.name || "Untitled") + "”. Loading it replaces the map you have open" + ({ kept: ". Yours stays in this browser: to go back to it, choose File, then\u00a0Home.", unchanged: ", which you have not changed.", lost: "." })[IO.openMapFate()], "Load it", load), () => askToReplace("The pasted map", "Load it anyway", load));
    }
  }

  /* ---------------- init ---------------- */
  function refreshAll() { propsKey = ""; railKey = ""; linkLevelChoice = null; renderTopbar(); renderToolOptions(); renderCatalog(); renderProps(true); renderStatus(); }
  function init() {
    ((store.get("collapsed") as string[] | null) || []).forEach((id) => collapsed.add(id));
    ((store.get("libOpen") as string[] | null) || []).forEach((id) => libOpen.add(id));
    Raycaster.setReduceMotion(reduceMotionOn());
    Raycaster.setDetail(fpDetailPref()); Raycaster.setSmooth(store.get("fpSmooth") === "on"); Raycaster.setReadings(readingsOn()); Raycaster.setMouseMode(fpMousePref()); Raycaster.setAmbience(store.get("ambience") === "on", ambienceVolPref());
    try { const mq = window.matchMedia("(prefers-reduced-motion: reduce)"); mq.addEventListener("change", () => { if (!ownReduceMotion()) Raycaster.setReduceMotion(systemReducesMotion()); }); } catch (e) { /* older browsers: the value read at start-up stands */ }
    // The map style is chosen in the top bar's Style list (setStyle) and kept in this browser, not in the map.
    const savedStyle = store.get("style") as string | null; if (savedStyle && Render2D.STYLES[savedStyle]) S().styleId = savedStyle;
    $("btnUndo").onclick = () => Editor.undo(); $("btnRedo").onclick = () => Editor.redo();
    $("btnSave").onclick = () => IO.save(); $("btnShare").onclick = openShare;
    $("btnHelp").onclick = openHelp; $("btnPrefs").onclick = openPrefs;
    // The map chip: the left part opens its menu, the right part changes the setting.
    $("btnMapMenu").onclick = () => toggleMenu($("mapMenu"), $("btnMapMenu"), fillMapMenu);
    $("btnSettingPart").onclick = openSettingPicker;
    $("btnFile").onclick = () => { toggleMenu($("fileMenu"), $("btnFile")); void Keeper.refresh(); };
    Keeper.onChange(showEarlier);
    const menuItem = (id: string, fn: () => void) => { $(id).onclick = () => { closeMenu(); fn(); }; };
    menuItem("btnRename", openRename); menuItem("btnChangeSetting", openSettingPicker); menuItem("btnNewFromSetting", () => openNewMap(false));
    menuItem("btnNew", () => openNewMap(false)); menuItem("btnLoad", () => IO.pickFile()); menuItem("btnHome", () => openHomeScreen());
    menuItem("btnExport", () => openExport(false)); menuItem("btnExportPlayer", () => openExport(true)); menuItem("btnStandees", openStandees);
    menuItem("btnMatSheet", openMatSheet);
    menuItem("btnPrintMap", () => openPrintDialog({ h, openModal, closeModal, toast, io: IO, namedPick, map: S().map, level: Editor.level(), showGrid: S().showGrid, showLight: S().showLight }));
    menuItem("btnTvMode", () => {
      const st = S(), v = st.view, cv = $("cv");
      openTvMode({ h, openModal, closeModal, confirmBox, takeKeys: (keys) => { tvKeys = keys; }, fullScreen: platform.fullScreen, scale: { get: () => store.get("tvScale"), set: (s) => store.set("tvScale", s) }, named: namedPref(),
        map: st.map, levelIndex: st.levelIndex, at: { x: (cv.clientWidth / 2 - v.ox) / v.zoom, y: (cv.clientHeight / 2 - v.oy) / v.zoom }, styleId: st.styleId, showGrid: st.showGrid, showLight: st.showLight });
    });
    // The rail's Setting item opens and closes the setting picker, so a press on it must not close the picker first.
    document.addEventListener("pointerdown", (ev) => { if (menuEl && !menuEl.contains(ev.target as Node) && !menuAnchor!.contains(ev.target as Node) && !(menuEl === $("settingMenu") && (ev.target as Element).closest && (ev.target as Element).closest("#rail-setting"))) { closeMenu(); tapDone(ev); } }, true);
    // Two fingers on the map or a 3D view belong to that view, so a page that was zoomed on a text could not be zoomed back from there. While it is zoomed, they move and zoom the page (--z in index.html).
    const page = window.visualViewport!;
    page.onresize = () => { document.body.style.setProperty("--z", page.scale > 1.01 ? "pinch-zoom" : ""); };
    window.addEventListener("resize", () => { closeMenu(); hoverCard.hide(true); $("stHover").style.minWidth = ""; });
    hoverCard.init();
    // The view switcher. Clicking the view you are in does nothing, except Bird's-eye, where it refreshes the 3D view.
    $("btnView2d").onclick = () => { close3d(); if (S().mode === "fp") Raycaster.exit(); };
    $("btnView3d").onclick = open3d;
    $("btnViewFp").onclick = () => { if (S().mode !== "fp") goFirstPerson(); };
    // The levels list: + Add level, and the level menu's items. A disabled item does nothing.
    // While walking, the list keeps naming the walker's level: a new level has no floor to stand on yet.
    $("btnAddLevel").onclick = () => {
      const name = Editor.addLevel(); // while walking, Editor.syncWalk keeps the list on the walker's level
      if (S().mode === "fp") toast("Added " + name + ". It has no floor yet: draw some on the Map view, then walk it.");
      else toast("Added " + name + ". Set its elevation in the Levels panel.");
    };
    for (const b of $("levelMenu").querySelectorAll<HTMLElement>(".mi")) b.onclick = () => { if (b.getAttribute("aria-disabled") === "true") return; closeMenu(); levelMenuAction(b.dataset.act!); };
    for (const b of $("levelActs").querySelectorAll("button")) b.onclick = () => { if (b.getAttribute("aria-disabled") !== "true") levelAct(b.dataset.act!); };
    // The level button on the map: its list switches level; its last line opens the Levels panel.
    $("btnLevel").onclick = () => toggleMenu($("levelPick"), $("btnLevel"), fillLevelPick, true);
    // The rail: a drawing tool picks the tool and opens its panel; Levels and Map open their panels; Setting opens the setting picker.
    $("rail").onclick = (ev) => { const b = (ev.target as Element).closest<HTMLElement>(".ri"); if (!b) return; if (b.dataset.tool) railTool(b.dataset.tool as ToolId); else railPanel(b.dataset.panel as SidePanel); };
    // Style, in the top bar: its list opens under the button's right edge. G, L and H still toggle Show from the keyboard.
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => { if (!$("mapBar").hidden) fitMapKeys(); }).observe($("mapBar"));
    $("btnStyle").onclick = () => toggleMenu($("styleMenu"), $("btnStyle"), fillStyleMenu, true);
    // A fitted map starts right of the quick tools and below the level button, so neither covers it until you pan or zoom.
    renderQuick();
    Editor.setInsetTop($("btnLevel").offsetTop + $("btnLevel").offsetHeight);
    Editor.setInsetLeft($("quickTools").offsetLeft + $("quickTools").offsetWidth);
    // Zoom out, Fit and Zoom in do what the -, 0 and + keys do. A fitted map also stays out from under them.
    $("btnZoomOut").onclick = () => Editor.zoomBy(1 / 1.3); $("btnZoomFit").onclick = () => Editor.fitView(); $("btnZoomIn").onclick = () => Editor.zoomBy(1.3);
    Editor.setCorner($("zoomTools").offsetWidth + 8, $("zoomTools").offsetHeight + 8);
    // The panel button in the top bar opens and closes the panel, as a click on the lit rail item does.
    $("btnLeft").onclick = () => setPanelOpen(!panelOpen());
    $("catalogSearch").addEventListener("input", () => renderCatalog());
    $("catalogSection").append(looks);
    $("catalogSection").addEventListener("focusin", (ev) => { // what the keyboard reaches in this section, from the search field to the last tile, stops above the cards
      const el = ev.target as HTMLElement, over = el.getBoundingClientRect().bottom - looks.getBoundingClientRect().top;
      if (over > 0 && looksKey && !looks.contains(el) && el.matches(":focus-visible")) $("left").scrollTop += over + 4;
    });
    $("libOpenAll").onclick = () => libOpenAll(true); $("libCloseAll").onclick = () => libOpenAll(false);
    lastTool = S().tool; if (DRAW_TOOLS.includes(lastTool)) panel = lastTool;
    if (store.get("panel") === "closed") $("app").classList.add("hide-left");
    else if (window.matchMedia && window.matchMedia("(max-width: 860px)").matches) $("app").classList.add("hide-left"); // a narrow window starts with the map, not remembered

    Bus.on("map", () => {
      if (sharedMap && sharedMap !== S().map) closeModal(); // a file that was read slowly arrived behind the Share window: its links are the old map's
      if (editorMap && editorMap !== S().map) { retirePlayerCopy(); if (typedIn) leaveTyping(); }
      editorMap = S().map;
      refreshAll(); focusMap(); compareNumbers();
    });
    Bus.on("change", () => { retirePlayerCopy(); compareNumbers(); renderTopbar(); renderCatalog(); renderProps(); renderStatus(); if (panel === "object" && S().objectMode === "dress") renderToolOptions(); }); // Another arrangement may have nothing to replace now
    Bus.on("selection", () => { linkLevelChoice = null; renderProps(); renderMapBar(); renderStatus(); compareNumbers(); }); // a change of level is a selection
    // A tool key or a pick from elsewhere switches the panel to that drawing tool; it does not reopen a panel the DM closed.
    Bus.on("tool", () => {
      const t = S().tool;
      if (t !== lastTool) { lastTool = t; if (DRAW_TOOLS.includes(t)) panel = t; }
      renderTopbar(); renderToolOptions(); renderCatalog(); renderProps(); renderStatus();
    });
    Bus.on("hover", () => { renderStatus(); if (S().tool === "select" && S().selectArea) { renderMapBar(); renderProps(); } }); // the size follows a drag
    MyPrebuilts.onChangedElsewhere(shelfChanged);
    Bus.on("view", () => { renderStatus(); if (leaving && location.origin !== "null") leaving.postMessage({ type: "gridwalk:leave", view: S().view } satisfies Msg3d, location.origin); }); // so the departing 3D view ends on the map as it is now
    Bus.on("mode", () => { $("app").classList.toggle("walking", S().mode === "fp"); renderTopbar(); renderStatus(); if (S().mode !== "fp") focusMap(); }); // Walk can move and zoom the map
    // Which way the keyboard last reached the map: only Tab shows the map's ring (see focusMap).
    window.addEventListener("keydown", (ev) => { tabNav = ev.key === "Tab"; if (tabNav) mouseBtn = null; else if (ev.key === " " && ev.target === mouseBtn) ev.preventDefault(); }, true); // Space after a mouse click on a button pans; it does not press the button again
    window.addEventListener("pointerdown", () => { tabNav = false; $("stage").classList.remove("kbmap"); }, true); // a click on the map that already has the keyboard puts the ring away
    $("cv").addEventListener("focus", () => $("stage").classList.toggle("kbmap", tabNav && !mapSilent));
    $("cv").addEventListener("blur", () => $("stage").classList.remove("kbmap"));

    // The top bar works in every view, so a menu or dialog can open while walking. This capture listener is added before the
    // raycaster's own (which it adds on entering first person), so it runs first: Esc closes the menu or dialog instead of
    // leaving Walk, and while a dialog is open its fields get the keys instead of the walker.
    window.addEventListener("keydown", (ev) => {
      // Outside a text field, Backspace has nothing for the browser to do, and in WebKit on Windows it leaves the page. The editor still reads the key.
      if (ev.key === "Backspace" && !takesText(ev.target as HTMLInputElement)) ev.preventDefault();
      if (tvKeys && tvKeys(ev)) { ev.stopImmediatePropagation(); return; }
      if (fileKey(ev)) return;
      // A held Esc has done its one thing. Its repeats would close the window that came back, or the window behind a list.
      if (ev.key === "Escape" && ev.repeat && (closePopup || menuEl || modalOpen())) { ev.preventDefault(); ev.stopImmediatePropagation(); return; }
      // A held Enter would also press the button that the first press brought up: after Remove, the next map in Home. One press, one button.
      if (ev.key === "Enter" && ev.repeat && (ev.target === handedBack || (modalOpen() && (ev.target as Element).tagName === "BUTTON"))) ev.preventDefault();
      if (ev.key === "Enter" && !ev.repeat) handedBack = null;
      if (ev.key === "Escape" && closePopup) { closePopup(); ev.preventDefault(); ev.stopImmediatePropagation(); return; }
      if (ev.key === "Escape" && (menuEl || modalOpen())) {
        const back = menuEl && menuEl.contains(document.activeElement) ? menuOpener : null; // Esc from inside a menu hands focus back to its button
        if (!closeMenu()) closeModal(); else if (back) back.focus();
        ev.preventDefault(); ev.stopImmediatePropagation(); return;
      }
      // While focus is inside an open menu, its navigation keys belong to it: Tab must not start Walk, arrows must not nudge
      // the selection or move the walker, and Enter, Space and Delete act on the focused item, not the map. Letter shortcuts
      // (G, L and H beside an open Style list) and Ctrl or Cmd shortcuts (save, undo) still reach the editor.
      if (menuEl && menuEl.contains(ev.target as Node) && !ev.ctrlKey && !ev.metaKey && MENU_KEYS.has(ev.key)) { if (menuKeys(ev)) ev.preventDefault(); ev.stopImmediatePropagation(); return; }
      if (S().mode === "fp" && modalOpen()) ev.stopImmediatePropagation();
      // ? while walking: the walker ignores it, so open the cheat sheet here (the Walk bar says "? more keys"). Mouse lock gives the pointer back first.
      else if (S().mode === "fp" && ev.key === "?" && !menuEl && !ev.ctrlKey && !ev.metaKey) { Raycaster.releaseMouse(); openHelp(); ev.preventDefault(); ev.stopImmediatePropagation(); }
    }, true);
    document.addEventListener("input", noteTyping, true); document.addEventListener("change", noteTyping, true);
    window.addEventListener("pointerdown", pressDropped, true); document.addEventListener("pointerup", pressDropped);
    window.addEventListener("keydown", onKeyDown); window.addEventListener("keyup", onKeyUp); window.addEventListener("paste", onPaste);
    // A copy or cut that the editor leaves to the browser, as in a field, makes the system clipboard newer than the objects. With nothing selected it copies nothing.
    for (const type of ["copy", "cut"]) window.addEventListener(type, () => {
      const a = document.activeElement as HTMLInputElement | null; // a field keeps its selection to itself in Firefox
      if (type === "cut" && !(a && takesText(a))) return; // a cut in a box that can only be read copies nothing
      if (String(window.getSelection()) || (a && a.selectionStart !== a.selectionEnd)) copyRefused = false;
    });
    // Blur also covers a click into the Bird's-eye frame, which the page's own pointerdown listener never sees.
    window.addEventListener("blur", () => { const st = S(); st.spaceDown = false; st.altDown = false; closeMenu(); });
    // A click on a button leaves focus there (so Tab and Shift+Tab move on from it, issue 75); single-key shortcuts still work, and Space pans (see mouseBtn).
    // If the click left nothing focused (the button went away on re-render), the map takes the keyboard.
    // A press of Enter or Space on a button (detail 0) keeps focus there, so keyboard users stay where they were.
    // Buttons inside an open menu keep focus (PR 70 review): the Style list closes on a pick, and its keys stay in it while open.
    document.addEventListener("click", (ev) => { const b = (ev.target as Element).closest && (ev.target as Element).closest<HTMLButtonElement>("button"); if (b && ev.detail > 0 && !b.closest("#modalRoot") && !(menuEl && menuEl.contains(b))) { mouseBtn = b; setTimeout(() => { const a = document.activeElement; if (!a || a === document.body) focusMap(); }, 0); } }); // a menu or dialog the click opened keeps the keyboard it took
  }

  return { init, focusMap, toast, openNewMap, openHelp, openPrefs, openTextDump, openImage, openShare, addPrebuilts: (files, unused) => addPrebuilts(prebuiltsKit, files, unused), confirmBox, askToReplace, closeModal, setSaveStatus, refreshAll, goFirstPerson, rememberGen, handoff3d, creaturesHandoff, typing, tell };
})();

export { UI };
