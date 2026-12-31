import { FENCES, isFence, isGate } from "../core/fences";
import { CATALOG, CATALOG_BY_ID, COUNTERPART, DOOR_VARIANTS, SCHEMA_VERSION, SETTINGS, TERRAIN_BY_ID, WINDOW_VARIANTS, effSize, getEdge, isConnector, locateObject, makeCell, makeEdge, makeLevel, makeMap, makeObject, migrate, playerView, roundTripOk, publicNumbers, serialize, setEdge } from "../core/model";
import type { NamedCreatures } from "../core/model";
import { Library } from "../core/library";
import { isLibraryText } from "../core/personal";
import { History, createHistory } from "../core/history";
import { Generators } from "../core/generators";
import { decodeMapLink, isMapLink, withoutCovered, type MapLinkDecoded } from "../core/map-link";
import { Render2D } from "./render2d";
import { UI } from "./ui";
import { Bus, Editor } from "./editor";
import { Raycaster } from "./raycaster";
import { Keeper, PATIENCE_MS } from "./earlier-maps";
import { platform } from "../platform/index";
import { routeStartupLink, type LinkClaimant } from "../platform/startup-link";
import type { KeptMap, OpenedFile } from "../platform/types";
import type { CatalogEntry, Cell, Edge, EdgeSide, GridMap, Level, LinkDecoded, LinkParams, MapObject, Op } from "../core/types";
import type { ExportPngOptions, IOApi, MatLayout, MatPage, PaperSheet, PlacedStandee, SavedState, SelfCheckResult, StandeeItem, StandeeSize } from "./types";

/** What a mat sheet shows for one thing: a symbol or key row. Fields vary by kind (a tint swatch, a hatch, a shape with a mark), so all but the name are optional. */
interface MatSymbol { name: string; mark?: string; shape?: string; tint?: string; hatch?: boolean; dest?: string | null; /** An edge drawn as a thin broken line, because it is no wall: a fence. */ low?: boolean; /** An edge drawn as a thin line with ticks: where the floor of a level with open edges ends. */ drop?: boolean }
/** A row of a section's map key that is not a symbol: a numbered note. dest is the level a connector leads to. */
interface MatLine { name: string; dest?: string | null }
/** The key of one object type on a mat sheet. */
interface MatKey { name: string; shape: string; mark: string }
interface MatBounds { x: number; y: number; w: number; h: number }
/** An edge on a sheet, in cells from the section's top left. out: for a drop, the side with no floor. */
interface MatEdgeMark { x: number; y: number; side: EdgeSide; symbol: MatSymbol; out?: -1 | 1 }
interface MatOccupant { x: number; y: number; keys: MatKey[] }
/** One printed region of a level: its bounds, what is drawn in it and its key. */
interface MatSection extends MatBounds {
  walls: MatEdgeMark[]; marks: MatEdgeMark[]; notes: MatLine[]; legend: MatSymbol[]; badges: Map<string, { x: number; y: number; id: number }>;
  occupants: Map<string, MatOccupant>; footprints: MatBounds[]; tintById: Map<string, string>;
}
/** io.ts narrows the shared MatLayout, whose sections no other file reads, to its own section type. */
interface MatLayoutSelf extends MatLayout { sections: MatSection[] }
/** The only fields of a map that a mat page title reads. */
interface MatTitles { name: string; levels: Pick<Level, "id" | "name" | "elevation">[] }
/** IO as this file defines it: the shared IOApi plus the members only this file reads. */
interface IOSelf extends IOApi {
  init(): void;
  /** Start watching for map files dropped on the map (and files that arrive some other way). start() calls it after it has chosen the first map. */
  watchFiles(): void;
  /** Open a file the platform gave: a picked, dropped or held file. False (after a toast) when it cannot be read, or holds prebuilts and no map. */
  openFile(file: OpenedFile): boolean;
  /** True from an autosave that failed until one works again. */
  autosaveFailing(): boolean;
  standeeSize(typeId: string): StandeeSize;
  matLayout(level: Level, paper: string): MatLayoutSelf;
  matPages(map: GridMap, levelIndex: number, player: boolean, paper: string): { count: number; layout: MatLayoutSelf; draw(i: number): HTMLCanvasElement };
  drawMatPage(level: Level, layout: MatLayoutSelf, index: number, map: MatTitles, levelIndex: number, player: boolean): HTMLCanvasElement;
  matPageFrame(c: CanvasRenderingContext2D, sheet: PaperSheet, title: string, subtitle: string, footer?: string): void;
}

/* ======================================================================
   SECTION: IO
   Save and load as JSON files. State lives in memory; localStorage is an
   optional autosave only, always inside try/catch.
   Saving asks platform.files.save(), which on the web picks the first route that works where the page is running (src/platform/web-files.ts):
     1. hosted viewer with a downloads capability (window.claude)
     2. a normal browser download (page opened as a local file or on a site)
   and when it says unavailable, this section shows the third route:
     3. a dialog with the JSON to copy
   ====================================================================== */
const IO: IOSelf = (() => {
  let dirty = false, timer: ReturnType<typeof setTimeout> | null = null;
  /** An edit is saved this long after the last one, and at the latest this long after the first one that is not saved yet. */
  const REST_MS = 900, LATEST_MS = 2000;
  /** The first edit after a pause (REST_MS) is saved at once, unless a save takes longer than this. People close a tab right after one last edit, and
      Firefox may give the closing page no time to save. */
  const QUICK_MS = 10;
  /** When the first unsaved edit was made (null: none waits), and how long the last save by the timer took. */
  let unsavedSince: number | null = null, saveCost = 0;
  /** When the map last changed or was opened, whether the drag that is under way began after a pause, and whether the save that waits now is one at once. */
  let lastChange = 0, dragRested = false, atOnce = false;
  /** Where the open map came from or was last saved, as the platform names it (OpenedFile.handle, SaveOutcome.handle). The web gives none, so this stays null there.
      The handle belongs to one map: it is dropped when New map, a link, a sample, an autosave or a file replaces the map (the "map" event, below), and save() uses it only while the map it was kept for is still open. A PNG never carries it. */
  let mapHandle: { map: GridMap; handle: string } | null = null;

  const toJSON = (map: GridMap) => JSON.stringify(serialize(map));
  const fileName = (map: Pick<GridMap, "name">) => ((map.name || "map").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "map") + ".battlemap.json";

  function markClean(label?: string) { dirty = false; UI.setSaveStatus(label || "Saved"); }
  /** Save a PNG through the platform. Resolves true when the file went out, null when the person declined, false when there is no route (the caller then shows the picture to save by hand). */
  async function savePng(blob: Blob, name: string): Promise<boolean | null> {
    let bytes: Uint8Array;
    try { bytes = new Uint8Array(await blob.arrayBuffer()); } catch (e) { return false; }
    const out = await platform.files.save({ suggestedName: name, mime: "image/png", data: bytes });
    return out.status === "saved" ? true : out.status === "cancelled" ? null : false;
  }
  /** PNG of the current level at a chosen number of pixels per cell. With o.player the image is a player copy:
      playerView drops secret doors, hidden traps, DM markers, labels, notes and creatures before anything is drawn. With o.creatures the creatures stay: an automatic label stays whole, and one the DM named shows its kind and a new number, or nothing (o.named). */
  function exportPng(o: ExportPngOptions) {
    const st = Editor.state, L = Editor.level(), player = !!o.player, creatures = player && !!o.creatures;
    let cv: HTMLCanvasElement;
    try { cv = Render2D.renderToCanvas(st.map, player ? playerView(L, { creatures, named: o.named }) : L, o.pxPerCell, { wholeTokens: true, styleId: o.styleId, showGrid: o.showGrid, showLight: st.showLight, labels: player ? creatures : o.labels, dpr: Math.max(1, o.pxPerCell / 40) }); } catch (e) { UI.toast("Could not render the image: " + (e as Error).message, "error"); return; }
    // A Player copy goes to the players, so its file name carries neither the map name nor the level name (either can give the plot away).
    const lvIdx = Math.max(0, st.map.levels.indexOf(L)), name = player ? "handout-level-" + (lvIdx + 1) + "-player-" + o.pxPerCell + "px.png" : fileName(st.map).replace(".battlemap.json", "") + "-" + (L.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "level") + "-" + o.pxPerCell + "px.png";
    cv.toBlob(async (blob) => {
      if (!blob) { UI.toast("This browser could not encode an image that large. Try a smaller scale.", "error"); return; }
      const ok = await savePng(blob, name);
      if (ok) UI.toast("Exported " + name + " (" + cv.width + " x " + cv.height + " px).");
      else if (ok === null) UI.toast("Export cancelled.");
      else UI.openImage("Save your map image", "Downloads are not available in this view. Right-click or long-press the image to save it as " + name + ".", cv.toDataURL("image/png"));
    }, "image/png");
  }
  /** Write any edit still waiting on the autosave timer now, so the next map to arrive cannot take its place. Writes nothing when there are no unsaved edits, unless force is true: a clean map (just created, loaded or opened) was never written, so a caller about to replace it forces the write to keep it. False when a write was tried and failed. */
  function flushAutosave(force?: boolean): boolean { stopTimer(); return dirty || force || halfTyped() ? autosave() : true; }
  function stopTimer() { clearTimeout(timer!); timer = null; unsavedSince = null; atOnce = false; }
  /** Save soon. More edits put it off, but not for ever. */
  function saveSoon() {
    const t = performance.now(), drag = !!Editor.state.drag, rested = dragRested || t - lastChange > REST_MS;
    lastChange = t; dragRested = drag && rested; // a drag is one edit, and its end is the time to save it
    if (unsavedSince === null) unsavedSince = t;
    if (atOnce) return; // that save takes this edit as well
    // Not on a hidden page: in a tab that closes, Chromium still lets the field report that was being typed in, also when it was only emptied for a new text.
    atOnce = rested && !drag && saveCost < QUICK_MS && !document.hidden;
    clearTimeout(timer!); timer = setTimeout(timedSave, atOnce ? 0 : Math.min(REST_MS, Math.max(0, unsavedSince + LATEST_MS - t)));
  }
  /** On a map so large that a save would show as a stutter, wait for the end of a brush stroke or a drag, for at most as long again. */
  function timedSave() {
    const t = performance.now(), quick = atOnce;
    atOnce = false;
    if (quick && (Editor.state.drag || UI.typing())) { saveSoon(); return; } // something new has begun, and its end will be saved
    if (saveCost > 25 && Editor.state.drag && unsavedSince !== null && t - unsavedSince < 2 * LATEST_MS) { timer = setTimeout(timedSave, 100); return; }
    autosave(); saveCost = performance.now() - t;
  }
  /* ---- A save in the middle of typing ----
     A field tells the map its text when the DM leaves it. A save cannot wait for that, so it reads the field as well. The map on screen, Undo, Redo and the
     field know nothing of it. */
  /** The field whose text the last save took in. The next key in it makes that save an old one (init). */
  let took: Element | null = null;
  /** The field that is typed in now, when a save takes it in. A number may be half typed, so only Ctrl+S takes one, and every save after that until the next key. */
  function typed(numbers?: boolean) { const el = Editor.state.mode === "2d" ? UI.typing() : null; return el && (el.type !== "number" || numbers || el === took) ? el : null; }
  /** The open map with that field's text in it. Null when the text changes nothing: the old name typed back, or a seed. */
  const textWith = (el: NonNullable<ReturnType<typeof typed>>) => { const map = Editor.state.map; return Bus.hush(() => History.tentative(map, () => UI.tell(el), () => textOf(map))); };
  /** The open map as the DM sees it, with the text that is still being typed. */
  function textNow(numbers?: boolean) {
    const el = typed(numbers), was = took, text = el && textWith(el);
    took = text && el;
    if (took && took !== was) markDirty();
    return text || textOf(Editor.state.map);
  }
  /** Something is typed that no save has taken in yet. */
  const halfTyped = () => { const el = typed(); return !!el && el !== took && !!textWith(el); };
  /** The page is being hidden or closed, and may not come back: save what is not saved yet, with a name or a note that is still being typed. */
  function leaving() { if (timer !== null || waitingForSlot || autosaveFailing || Keeper.onItsWay() || halfTyped()) autosave(); }
  let waiter: ((last: boolean) => void) | null = null, waitTimer: ReturnType<typeof setTimeout> | null = null;
  /** Go on with something that replaces the open map once the browser has a copy of it, and ask first when it cannot. A save on its way gets a moment
      to land, because until then the map is only on screen. In a healthy browser that is a few milliseconds. force: see flushAutosave. wanted: false once the DM
      has left the dialog the choice was made in, and then neither happens. */
  function whenSafe(go: () => void, ask: () => void, force?: boolean, wanted?: () => boolean) {
    const map = Editor.state.map;
    clearTimeout(waitTimer!); waiter = null;
    const attempt = (last: boolean) => {
      const safe = Editor.state.map === map && flushAutosave(force);
      if (Editor.state.map === map && !safe && !last && lastText !== null && Keeper.standing(lastText) === "pending" && !autosaveFailing) { waiter = attempt; return; }
      clearTimeout(waitTimer!); waiter = null;
      if (Editor.state.map === map && (!wanted || wanted())) { if (safe) go(); else ask(); }
    };
    waitTimer = setTimeout(() => { if (waiter) waiter(true); }, PATIENCE_MS);
    attempt(false);
  }
  function markDirty() {
    dirty = true; Keeper.touched(); showUnsaved();
    saveSoon();
  }
  /** True from an autosave that failed until one works again. The status bar says so for as long as it lasts, and the banner shows once. */
  let autosaveFailing = false;
  const showUnsaved = () => UI.setSaveStatus(autosaveFailing ? "Unsaved changes, autosave is not working" : "Unsaved changes", true);
  /** The text of the open map at its last autosave, and the timer that runs while the autosave slot still holds the only copy of another map. */
  let lastText: string | null = null, slotTimer: ReturnType<typeof setTimeout> | null = null, waitingForSlot = false;
  /** True when autosaveFailing is about that wait, not about a refused write: then a kept map ends it too. */
  let heldUp = false;
  /** The notices already shown about maps the browser could not keep: one for the browser, and one for each map left behind. */
  let toldRefused = false; const toldLeft = new Set<string>();
  const textOf = (map: GridMap) => ({ doc: toJSON(map), name: map.name || "Untitled map", settingId: map.settingId });
  function worksAgain() { if (autosaveFailing) { autosaveFailing = heldUp = false; if (dirty) showUnsaved(); } }
  /** Keep the open map in two places: with the earlier maps (Keeper, which answers later) and in the autosave slot (at once).
      The slot is left alone while it holds the only copy of another map; keptChanged() writes it once that copy is safe.
      False when the DM would lose unsaved changes by replacing the map now: the slot was refused, or the earlier maps cannot take it. The DM hears of
      a refusal only while the map has unsaved changes, because a map just saved to a file is safe. */
  function autosave(): boolean {
    const ok = keepText(textNow());
    stopTimer(); // last: a browser may stop a closing page in the middle of the save, and the next event of the closing (init) then still knows that something waits
    return ok;
  }
  function keepText(text: ReturnType<typeof textOf>): boolean {
    if (!Keeper.worthKeeping()) return true; // a blank canvas, a sample or a file nobody has edited, or an older text of a map (Keeper, settle)
    lastText = text.doc;
    Keeper.keep(text);
    clearTimeout(slotTimer!); waitingForSlot = !Keeper.slotFree();
    if (waitingForSlot) {
      slotTimer = setTimeout(tellRefusals, PATIENCE_MS + 50);
      const now = Keeper.standing(text.doc);
      return now === "kept" || (now === "pending" && !dirty); // on its way is not kept: until it lands, these changes are only on screen (whenSafe waits for it)
    }
    let failure: unknown = null;
    try { Keeper.writeSlot(text.doc); } catch (e) { failure = e || true; }
    if (!failure) {
      worksAgain();
      return !dirty || Keeper.standing(text.doc) !== "refused";
    }
    if (dirty && (!autosaveFailing || heldUp)) {
      autosaveFailing = true; heldUp = false; showUnsaved();
      const full = (failure as { name?: unknown }).name === "QuotaExceededError";
      UI.toast((full ? "Autosave has stopped, because this browser's storage is full." : "Autosave is not working, because this browser is blocking storage.") + " Save the map to a file to keep your changes.", "error");
    }
    return false;
  }
  /** The earlier maps answered: a save landed or was refused. Write the slot if it was waiting for that, then say what the DM has to know. */
  function keptChanged() {
    if (waitingForSlot && Keeper.slotFree()) autosave();
    tellRefusals();
    if (waiter) waiter(false);
    if (goOn) goOn(false);
  }
  /** Tell the DM, once, when this browser cannot keep a map. A refused autosave has its own notice (autosave, above) and wins. */
  function tellRefusals() {
    const now = lastText === null ? "kept" : Keeper.standing(lastText), full = Keeper.failing() === "full";
    if (heldUp && now === "kept") worksAgain();
    if (dirty && waitingForSlot && (now === "refused" || now === "slow") && !autosaveFailing) { // nowhere but on screen
      autosaveFailing = heldUp = true; showUnsaved();
      const other = "“" + Keeper.slotName() + "”";
      UI.toast(now === "slow" ? "This browser is slow to store " + other + ", so your changes to this map are not kept yet. Save this map to a file to be safe."
        : "Autosave is not working for this map, because this browser has room for only one map and is still keeping " + other + ". Save this map to a file to keep your changes, or choose File, then Home, and remove " + other + ".", "error");
    }
    const left = Keeper.leftBehind().filter((m) => !toldLeft.has(m.id));
    if (left.length && !autosaveFailing) {
      left.forEach((m) => toldLeft.add(m.id)); toldRefused = true;
      UI.toast("This browser " + (left[0].slow ? "is slow to store “" + left[0].name + "”." : "could not store “" + left[0].name + "”, because " + (full ? "its storage is full" : "it is blocking storage") + ".") + " It is still under File, then Home, until you close this page. Open it there and save it to a file.", "error");
    }
    if (!Keeper.failing()) toldRefused = false;
    else if (dirty && now === "refused" && !toldRefused && !autosaveFailing) {
      toldRefused = true;
      UI.toast(full ? "This browser's storage is full, so it will not keep this map once you open another. Save this map to a file, or make room: choose File, then Home, and remove some."
        : "This browser will not keep this map once you open another, because it is blocking storage. Save this map to a file first.", "error");
    }
  }
  /** What becomes of the open map when another one replaces it: kept under Earlier maps, unchanged (nothing of the DM's is in it), or lost. */
  function openMapFate(): "kept" | "unchanged" | "lost" {
    if (!Keeper.worthKeeping()) return "unchanged";
    const text = textNow();
    Keeper.keep(text); // an edit may still be waiting for its autosave
    const now = autosaveFailing || Keeper.failing() ? "refused" : Keeper.standing(text.doc);
    return now === "kept" || (now === "pending" && Keeper.inSlot(text.doc)) ? "kept" : "lost"; // on its way and nowhere else: promise nothing yet
  }
  function peekAutosave() {
    try {
      const raw = platform.autosave.read();
      if (!raw) return null;
      const m = JSON.parse(raw), newer = Keeper.newest(raw);
      return m && Array.isArray(m.levels) ? { name: newer ? newer.name : String(m.name || "Untitled map"), raw } : null;
    } catch (e) { return null; }
  }
  const GONE = "That map is no longer in this browser. It may have been removed in another\u00a0tab.";
  /** The Continue that waits for the store to say whether it has a newer text than the autosave. */
  let goOn: ((last: boolean) => void) | null = null;
  async function restoreAutosave(wanted?: () => boolean): Promise<void> {
    const a = peekAutosave();
    const gone = !a || await Keeper.namedGone();
    if (wanted && !wanted()) return;
    if (!a || gone) { UI.toast(GONE, "error"); void Keeper.refresh(); return; } // the list may be shorter too
    const attempt = (last: boolean) => {
      const newer = Keeper.newest(a.raw);
      if (newer === undefined && !last) { goOn = attempt; return; }
      goOn = null; clearTimeout(limit);
      if (wanted && !wanted()) return;
      UI.closeModal();
      if (newer) loadText(newer.doc, "autosave", newer); else loadText(a.raw, "autosave", "continued");
      if (newer === undefined) UI.toast("This browser is slow to answer. If your last changes are not on this map, look under File, then\u00a0Home.", "warn");
    };
    const limit = setTimeout(() => { if (goOn === attempt) attempt(true); }, PATIENCE_MS);
    attempt(false);
  }

  async function save() {
    const map = Editor.state.map, text = textNow(true), json = text.doc, name = fileName(text);
    let verified = false;
    try { verified = JSON.stringify(serialize(migrate(JSON.parse(json)))) === json; } catch (e) { verified = false; }
    const done = () => { markClean(verified ? "Saved, round trip verified" : "Saved"); UI.toast("Saved " + name + (verified ? ". Round-trip check passed." : ".")); if (textNow().doc === json) Keeper.savedToFile(json); autosave(); };
    const dump = (why: string) => UI.openTextDump("Copy your map", why + " Copy the JSON below and keep it in a file named " + name + ". To bring it back, use File, then Open with that file, or copy the JSON and press Ctrl+V on the map.", json);
    if (!verified) UI.toast("Round-trip check failed. The file is still written; please report this.", "error");
    // No await before this call: the platform starts the download inside the click, and browsers refuse one that starts later.
    const handle = mapHandle && mapHandle.map === map ? mapHandle.handle : undefined;
    const out = await platform.files.save(handle === undefined ? { suggestedName: name, mime: "application/json", data: json } : { suggestedName: name, mime: "application/json", data: json, handle });
    if (out.status === "saved") {
      // Another map can replace this one while the save is in flight (the hosted viewer, a desktop save dialog): then it was not this map that was marked saved.
      if (Editor.state.map !== map) return;
      mapHandle = out.handle === undefined ? null : { map, handle: out.handle };
      done();
    } else if (out.status === "cancelled") UI.toast("Save cancelled.");
    else dump(whyNoFile(out.reason));
  }
  const whyNoFile = (reason: Parameters<IOApi["whyNoFile"]>[0]) => (reason === "no-route" ? "File downloads are not available in this view." : reason === "host-failed" ? "The download did not go through." : "This browser blocked the download.");

  /** how: "pasted" and "continued" (the autosave) are kept from the start; a file is kept from its first edit. A kept map passes its record. */
  function loadText(text: string, source?: string, how: "file" | "pasted" | "continued" | KeptMap = "file"): boolean {
    let map: GridMap; const warnings: string[] = [];
    try { map = migrate(JSON.parse(text), warnings); } catch (e) {
      UI.toast("Could not load " + (source || "the file") + ". " + (e instanceof SyntaxError ? "It is not valid JSON." : (e as Error).message), "error");
      return false;
    }
    Editor.setMap(map);
    if (typeof how === "string") mapArrived(how, text); else Keeper.opened(how, textOf(map));
    if (typeof how !== "string" && Keeper.unstored()) { dirty = true; showUnsaved(); saveSoon(); } // the store never took it, so its changes can still be lost
    else markClean(source === "autosave" ? "Restored autosave" : "Loaded");
    UI.toast("Loaded “" + map.name + "”: " + map.levels.length + " level" + (map.levels.length === 1 ? "" : "s") + ".");
    [...new Set(warnings)].slice(0, 3).forEach((w) => UI.toast(w));
    return true;
  }
  /** Say how the map now on screen came here, right after Editor.setMap. A starter layout, a linked and a pasted map exist nowhere else, so they are kept at once. */
  function mapArrived(how: Parameters<typeof Keeper.arrived>[0], raw?: string) { Keeper.arrived(how, () => textOf(Editor.state.map), raw); }
  /** Open one of the earlier maps. The open map is kept first, by the same rules as for a file; the list stays on screen when the map will not open. wanted: see whenSafe. */
  async function openEarlier(id: string, replaceAnyway?: boolean, wanted?: () => boolean): Promise<void> {
    let kept: KeptMap | null;
    try { kept = await Keeper.read(id); } catch (e) { UI.toast("This browser could not read that map just now. Try again, or reload the page.", "error"); return; }
    if (wanted && !wanted()) return;
    if (!kept) { UI.toast(GONE, "error"); return; }
    const from = kept, name = "“" + from.name + "”";
    try { migrate(JSON.parse(from.doc)); } catch (e) { UI.toast("Could not open " + name + ". " + (e instanceof SyntaxError ? "It is damaged." : (e as Error).message) + " It stays in the list.", "error"); return; }
    const go = () => { UI.closeModal(); loadText(from.doc, name, from); };
    if (replaceAnyway) go(); else whenSafe(go, () => UI.askToReplace("The map " + name, "Open anyway", go), false, wanted);
  }
  /** Open a file the platform gave: a picked, dropped or held file. A file that cannot be read gets the notice the editor always showed. A prebuilts file is
      recognised by what is in it, whatever its name: its prebuilts join the DM's own, and the map stays. */
  function openFile(file: OpenedFile): boolean {
    if ("failed" in file) { UI.toast("Could not read " + file.name + ".", "error"); return false; }
    if (isLibraryText(file.text)) { UI.addPrebuilts([file]); return false; }
    if (!loadText(file.text, file.name)) return false;
    mapHandle = file.handle === undefined ? null : { map: Editor.state.map, handle: file.handle };
    return true;
  }
  /** Whether text is a map loadText can open. */
  function isMap(text: string): boolean { try { migrate(JSON.parse(text)); return true; } catch (e) { return false; } }
  /** Open a picked or dropped file. It replaces the open map, so ask first when the browser refused to keep the unsaved changes (replaceAnyway: already asked).
      A file that will not open never asks: openFile says what is wrong with it, and the map stays. A prebuilts file never replaces the map, and it can be long, so it is known before isMap reads it all. */
  function openChosen(file: OpenedFile, replaceAnyway?: boolean) {
    const go = () => { openFile(file); };
    if (replaceAnyway || "failed" in file || isLibraryText(file.text) || !isMap(file.text)) go();
    else whenSafe(go, () => UI.askToReplace("The file " + file.name, "Open anyway", go));
  }
  /** Open what was dropped. Of several files, all that hold prebuilts are added together, with one message, and then no map is opened. Without any prebuilts, the first one is opened: only one map can be. */
  function openDropped(file: OpenedFile, others: OpenedFile[] = []) {
    const all = [file, ...others], sets = others.length ? all.filter((f) => !("failed" in f) && isLibraryText(f.text)) as { name: string; text: string }[] : [];
    if (sets.length) UI.addPrebuilts(sets, all.filter((f) => !sets.some((s) => s === f)).map((f) => f.name)); else openChosen(file);
  }
  // The picker starts inside the call (no await before it), so it starts inside the click or the key press. open() never rejects.
  function pickFile(replaceAnyway?: boolean) { platform.files.open().then((file) => { if (file) openChosen(file, replaceAnyway); }); }

  /** Acceptance checks that can run in the page: shown under "?" and callable from the console. */
  function selfCheck(): SelfCheckResult[] {
    const out: SelfCheckResult[] = [], map = Editor.state.map;
    const check = (name: string, fn: () => boolean | string) => { try { const r = fn(); out.push({ name, ok: r === true, detail: r === true ? "" : String(r) }); } catch (e) { out.push({ name, ok: false, detail: (e as Error).message }); } };
    check("Save then reload gives an identical map", () => roundTripOk(map) || "serialized output changed after reload");
    check("Sample maps round trip, link both ways, and the first three use every connector type", () => {
      for (const sm of Generators.SAMPLES) {
        const m = Generators.sample(sm.id), linked = new Set();
        if (!roundTripOk(m)) return sm.id + " changed after reload";
        for (const L of m.levels) for (const o of L.objects) if (o.props.linkedObjectId) { const p = locateObject(m, o.props.linkedObjectId); if (!p || p.object.props.linkedObjectId !== o.id) return sm.id + ": one-way link on " + o.typeId; linked.add(o.typeId); }
        for (const L of m.levels) for (const o of L.objects) if (COUNTERPART[o.typeId] && !o.props.linkedObjectId) return sm.id + ": unlinked " + o.typeId;
        if (sm.opts.allConnectors) { if (m.levels.length !== 3) return sm.id + " has " + m.levels.length + " levels"; for (const t of Object.keys(COUNTERPART)) if (!linked.has(t)) return sm.id + " has no linked " + t; }
      }
      return true;
    });
    check("Same seed and setting give the same map, for all " + SETTINGS.length + " settings", () => {
      for (const s of SETTINGS) {
        if (!Generators.hasGenerator(s.settingId)) return s.settingId + " names no map generator";
        const a = JSON.stringify(Generators.run(s.settingId, "check-42", { levels: 1 })), b = JSON.stringify(Generators.run(s.settingId, "check-42", { levels: 1 })), c = JSON.stringify(Generators.run(s.settingId, "check-43", { levels: 1 }));
        if (a !== b) return s.settingId + " differs between two runs";
        if (a === c) return s.settingId + " ignores the seed";
        if (!JSON.parse(a).levels.some((L: Level) => L.objects.some((o: MapObject) => o.typeId === "player_start"))) return s.settingId + " has no player start";
      }
      return true;
    });
    check("Schema v1 save migrates to v" + SCHEMA_VERSION, () => {
      const v1 = JSON.parse(JSON.stringify(serialize(map))); v1.schemaVersion = 1; delete v1.seed;
      const m = migrate(v1);
      return (m.schemaVersion === SCHEMA_VERSION && m.seed === null && m.levels.length === map.levels.length) || "unexpected result";
    });
    check("Every catalog type has a 2D icon and a first-person form", () => {
      const missing = CATALOG.filter((e) => e.placement !== "edge" && !Render2D.ICONS[e.icon2d]).map((e) => e.typeId);
      for (const e of CATALOG) if (e.placement !== "edge" && !(e.sprite3d.kind === "floor" || e.sprite3d.kind === "none" || (e.sprite3d.kind === "billboard" && Raycaster.hasSprite(e.typeId)))) missing.push(e.typeId + " (no first-person form)");
      return missing.length ? "missing: " + missing.join(", ") : true;
    });
    check("Every object draws", () => {
      const bad: string[] = [];
      for (const e of CATALOG) {
        if (e.placement === "edge" || e.creature) continue; // doors are drawn with the walls; creatures have the next check
        const [w, h] = e.footprint, z = 96 / Math.max(w, h), cv = document.createElement("canvas"); cv.width = cv.height = 96;
        const c = cv.getContext("2d")!; c.scale(z, z);
        try { Render2D.ICONS[e.icon2d](c, w, h); } catch (x) { bad.push(e.typeId + ": " + (x as Error).message); }
      }
      return bad.length ? bad.slice(0, 4).join("; ") : true;
    });
    check("Every creature names a real shape and feature, and draws", () => {
      // A bad row must fail here, not draw as a blank token: figure is the unguarded drawing, and the guard's own count is read too.
      const K = Render2D.kit, bad = [], before = K.figFails();
      for (const e of CATALOG) {
        if (!e.creature) continue;
        const { shape, feat } = e.creature, n = e.footprint[0];
        if (!K.FIGS[shape]) { bad.push(e.typeId + ": no shape " + shape); continue; }
        if (feat && !(K.FEATS[shape] && K.FEATS[shape][feat])) { bad.push(e.typeId + ": no feature " + feat + " on " + shape); continue; }
        try {
          // A fresh canvas always gives a 2D context.
          const cv = document.createElement("canvas"); cv.width = cv.height = 96; const c = cv.getContext("2d")!; c.scale(96 / n, 96 / n);
          K.figure(c, e.creature, n, n); Render2D.ICONS[e.icon2d](c, n, n);
          Raycaster.spriteCanvas(e.typeId, 64); Raycaster.spriteCanvas(e.typeId, 128);
        } catch (x) { bad.push(e.typeId + ": " + (x as Error).message); }
      }
      if (K.figFails() > before) bad.push((K.figFails() - before) + " figure(s) threw inside the map's guard");
      return bad.length ? bad.slice(0, 4).join("; ") : true;
    });
    check("A player copy hides creatures unless asked, keeps an automatic label whole and shows no digit of a name", () => {
      const L = makeLevel({ width: 6, height: 4 }); for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) L.cells[y][x] = makeCell("stone");
      const a = makeObject("goblin", 1, 1), b = makeObject("goblin", 2, 1); a.props.label = "Goblin 3"; b.props.label = "Grik the chief 7"; L.objects.push(a, b, makeObject("chest", 3, 1));
      const off = playerView(L).objects.map((o) => o.typeId).join(","), on = playerView(L, { creatures: true }).objects.map((o) => o.props.label + "/" + o.typeId).join(",");
      return (off === "chest" && on === "Goblin 3/goblin,Goblin 1/goblin,/chest") || "got " + off + " and " + on;
    });
    check("All " + Library.PREFABS.length + " prebuilts build cleanly", () => { const bad = Library.validate(); return bad.length ? bad.slice(0, 4).join("; ") : true; });
    check("Every setting names known terrain and objects", () => {
      const bad = [];
      for (const s of SETTINGS) {
        for (const t of [s.defaultTerrain, ...s.floorPalette]) if (!TERRAIN_BY_ID[t]) bad.push(s.settingId + ":" + t);
        for (const o of s.objectPalette) if (!CATALOG_BY_ID[o]) bad.push(s.settingId + ":" + o);
      }
      return bad.length ? bad.join(", ") : true;
    });
    check("Unversioned (v0) save migrates to v" + SCHEMA_VERSION, () => {
      const old = { name: "Old", settingId: "dungeon", level: { name: "L", width: 3, height: 2, cells: [[{ terrainId: "stone" }, null, null], [null, null, null]], edges: [{ x: 0, y: 0, side: "n", type: "door", open: true }], objects: [] } };
      const m = migrate(old);
      return (m.schemaVersion === SCHEMA_VERSION && m.levels.length === 1 && m.levels[0].edges[0].state === "open" && m.levels[0].cells[0][0]!.passable === true) || "unexpected migration result";
    });
    check("A player copy hides secret doors, hidden traps, DM markers and notes", () => {
      const L = makeLevel({ width: 6, height: 4 });
      for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) L.cells[y][x] = makeCell("stone", x === 0 && y === 0 ? "DM note" : "");
      setEdge(L, 2, 2, "n", { type: "secret" }); setEdge(L, 2, 0, "n", { type: "secret" }); // one between two floors, one on the outline, where no wall is drawn
      const lbl = makeObject("chest", 1, 1); lbl.props.label = "Hoard";
      L.objects.push(lbl, makeObject("pit", 2, 1), makeObject("monster_spawn", 3, 1), makeObject("note_pin", 4, 1), makeObject("lava", 5, 1), makeObject("boss", 4, 2));
      L.objects.push(makeObject("npc", 1, 2), makeObject("objective", 2, 2), makeObject("treasure", 3, 2), makeObject("player_start", 5, 2));
      const before = JSON.stringify(L), P = playerView(L), types = P.objects.map((o) => o.typeId).sort().join(",");
      if (JSON.stringify(L) !== before) return "playerView changed the level it was given";
      if (P.edges.some((e) => e.type === "secret") || getEdge(P, 2, 2, "n")?.type !== "wall") return "the secret door was not turned into a wall";
      if (getEdge(P, 2, 0, "n")) return "a secret door on the outline shows as the only wall drawn there";
      if (types !== "chest,lava,player_start") return "expected the chest, the lava and the player start to remain, got " + types;
      if (P.objects.some((o) => o.props.label)) return "a label survived";
      if (P.cells.some((row) => row.some((c) => c && c.note))) return "a note on a square survived";
        return true;
      });
    check("A share link reproduces its map", () => {
      for (const [id, o] of [["dungeon", { levels: 1, width: 30, height: 30, density: "normal", hazards: "normal" }], ["ship", { levels: 3, width: 30, height: 15, density: "normal", hazards: "normal" }], ["tower", { levels: 3, width: 24, height: 24, density: "busy", hazards: "none" }], ["village", { levels: 2, width: 40, height: 28, density: "sparse", hazards: "many" }]] as [string, Omit<LinkParams, "settingId" | "seed">][]) {
        const p = Object.assign({ settingId: id, seed: "check link" }, o), text = Generators.encodeLink(p), dec = text && Generators.decodeLink("#" + text);
        if (!dec || !dec.ok || !dec.versionMatches) return id + ": the link did not decode";
        const again = Generators.mapFromLink(dec.params), direct = Generators.newMap(id, "check link", o);
        if (JSON.stringify(serialize(again)) !== JSON.stringify(serialize(direct))) return id + ": the link opened a different map";
        const found = Generators.recoverLink(direct);
        if (!found || !Generators.linkReproduces(found, direct)) return id + ": no link could be recovered from the map";
      }
      return true;
    });
    check("Undo then redo restores the same map", () => {
      const scratch = migrate(serialize(map)), L = scratch.levels[0], before = JSON.stringify(serialize(scratch)), H = createHistory(); // private history, the real one is untouched
      const ops: Op[] = [
        { t: "cell", L: L.id, x: 0, y: 0, a: L.cells[0][0] ? Object.assign({}, L.cells[0][0]) : null, b: makeCell("water") },
        { t: "edge", L: L.id, x: 0, y: 0, side: "n", a: getEdge(L, 0, 0, "n") ? Object.assign({}, getEdge(L, 0, 0, "n")) : null, b: makeEdge(0, 0, "n", "door", "locked", "iron") },
        { t: "obj", L: L.id, id: "obj_selfcheck", idx: L.objects.length, a: null, b: Object.assign(makeObject("barrel", 1, 1, 90), { id: "obj_selfcheck" }) },
        { t: "prop", L: null, key: "name", a: scratch.name, b: "Renamed" },
      ];
      H.begin("check"); ops.forEach((op) => H.exec(scratch, op)); H.commit();
      const mid = JSON.stringify(serialize(scratch));
      H.undo(scratch); const undone = JSON.stringify(serialize(scratch));
      H.redo(scratch); const redone = JSON.stringify(serialize(scratch));
      return (undone === before && redone === mid && mid !== before) || "state differs after undo/redo";
    });
    return out;
  }

  function init() {
    Bus.on("change", markDirty);
    let shown: GridMap | null = null;
    Bus.on("map", () => {
      if (mapHandle && mapHandle.map !== Editor.state.map) mapHandle = null;
      if (shown === Editor.state.map) return;
      shown = Editor.state.map; Keeper.replaced();
      // What was waiting belonged to the map before this one, which Keeper still has.
      stopTimer(); lastChange = performance.now(); dragRested = false; clearTimeout(slotTimer!); slotTimer = null; waitingForSlot = false; lastText = null; took = null;
      if (heldUp) autosaveFailing = heldUp = false;
      setTimeout(tellRefusals, PATIENCE_MS + 200); // a save of the map before this one may be taking too long
    });
    Keeper.onChange(keptChanged);
    Keeper.begin();
    // A closed tab may say only the first of these, and a phone or a crash may say no more after it.
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") leaving(); });
    window.addEventListener("pagehide", leaving);
    document.addEventListener("input", (ev) => { if (took && ev.target === took) { took = null; markDirty(); } }, true);
  }
  function watchFiles() {
    const stage = document.getElementById("stage") as HTMLElement;
    // The whole window, so that a file dropped on the list of prebuilts, on an open menu or on a message arrives too. While a dialog is open nothing is taken, so a map dropped on it does not replace the one behind it.
    const dialogs = document.getElementById("modalRoot") as HTMLElement;
    platform.files.watchArrivals({ dropZone: "window", closed: () => !dialogs.hidden, hover: (over) => stage.classList.toggle("dropping", over), arrive: openDropped });
  }

  /* ---- Printing (#37): a print helper any page of true-size paper can go through, and the creature standee sheet built on it. ----
     Pages are canvases drawn at 300 dots per inch. printPages puts them in #printRoot as images sized in CSS inches, and the @media print rules in head.html show only that. */
  const PRINT_DPI = 300, PAPERS: Record<string, PaperSheet> = { letter: { w: 2550, h: 3300 }, a4: { w: 2480, h: 3508 } };
  /** Record the sheet's physical resolution immediately after the PNG header. */
  async function pngAtDpi(blob: Blob, dpi: number) {
    const chunk = new Uint8Array(21), fields = new DataView(chunk.buffer);
    const ppm = Math.round(dpi / 0.0254);
    fields.setUint32(0, 9); // data length
    chunk.set([0x70, 0x48, 0x59, 0x73], 4); // pHYs
    fields.setUint32(8, ppm); fields.setUint32(12, ppm); chunk[16] = 1; // both axes, metres
    let crc = ~0;
    for (const byte of chunk.subarray(4, 17)) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    fields.setUint32(17, ~crc);
    const headerEnd = 33; // signature and IHDR
    const parts = [blob.slice(0, headerEnd), chunk];
    const src = new DataView(await blob.arrayBuffer());
    let rest = headerEnd;
    for (let pos = headerEnd; pos < src.byteLength; pos += 12 + src.getUint32(pos)) {
      const type = src.getUint32(pos + 4);
      if (type === 0x49444154) break; // IDAT: all resolution metadata precedes the pixels
      if (type === fields.getUint32(4)) { // some canvas encoders supply their own pHYs
        parts.push(blob.slice(rest, pos));
        rest = pos + 12 + src.getUint32(pos);
      }
    }
    return new Blob([...parts, blob.slice(rest)], { type: "image/png" });
  }
  const SIDE_COLORS = { foe: "#c8372d", ally: "#2f7fd0", neutral: "#d9a521" }; // as the map token's ring (04-render2d.js SIDES)
  const SB_MARGIN = 0.4, SB_GUTTER = 0.12, SB_TAB = 0.5; // inches: the page margin, the gap between standees, and the depth of a base tab
  function clearPrintPages() {
    window.removeEventListener("afterprint", clearPrintPages);
    document.body.classList.remove("printing-sheets");
    const root = document.getElementById("printRoot") as HTMLElement;
    for (const img of root.children) URL.revokeObjectURL((img as HTMLImageElement).src);
    root.replaceChildren();
    document.getElementById("printPage")?.remove();
  }
  /** A sheet canvas as a PNG blob, encoded now, or null if the browser cannot encode it. Chromium's canvas.toBlob encodes
      in the page's idle time and, while the page is busy, waits up to 6.7 seconds a sheet before it forces the encode.
      A sheet is a fixed paper size, so encoding it directly takes a few dozen milliseconds and gives the same bytes. */
  function sheetPng(cv: HTMLCanvasElement): Blob | null {
    try {
      const url = cv.toDataURL("image/png"), comma = url.indexOf(",");
      if (!url.startsWith("data:image/png") || comma < 0) return null;
      const text = atob(url.slice(comma + 1)), bytes = new Uint8Array(text.length);
      for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
      return new Blob([bytes], { type: "image/png" });
    } catch (e) { return null; }
  }
  /** Show canvases as full-sheet images in #printRoot and open the browser's print dialog. paper is "letter" or "a4". Resolves once the dialog has been asked for. */
  async function printPages(pages: HTMLCanvasElement[], paper: string): Promise<void> {
    const root = document.getElementById("printRoot") as HTMLElement;
    const imgs: HTMLImageElement[] = [];
    for (const cv of pages) {
      const blob = sheetPng(cv);
      if (!blob) {
        for (const img of imgs) URL.revokeObjectURL(img.src);
        throw new Error("This browser could not encode a page.");
      }
      const img = new Image(); img.src = URL.createObjectURL(blob);
      img.style.width = cv.width / PRINT_DPI + "in"; img.style.height = cv.height / PRINT_DPI + "in"; img.alt = "";
      await img.decode().catch(() => {}); imgs.push(img);
    }
    clearPrintPages();
    const st = document.createElement("style"); st.id = "printPage";
    st.textContent = "@page { size: " + (paper === "a4" ? "A4" : "letter") + "; margin: 0; }";
    document.head.append(st);
    root.replaceChildren(...imgs);
    document.body.classList.add("printing-sheets");
    window.addEventListener("afterprint", clearPrintPages, { once: true });
    try { window.print(); } catch (err) { clearPrintPages(); throw err; }
  }
  /** Save canvases as PNG files through the same route as the map image: name-1.png, name-2.png. Resolves true, false (no download route) or null (declined). */
  async function savePages(pages: HTMLCanvasElement[], base: string, first = 1): Promise<boolean | null> {
    for (let i = 0; i < pages.length; i++) {
      const blob = sheetPng(pages[i]);
      if (!blob) return false;
      const ok = await savePng(await pngAtDpi(blob, PRINT_DPI), base + "-" + (first + i) + ".png");
      if (!ok) return ok;
    }
    return true;
  }
  /** What one standee prints, from the catalog: a base as wide as the creature's footprint (one inch a square) and two panels as big as its first-person billboard (sprite3d.w by height * 1.5 inches). */
  function standeeSize(typeId: string): StandeeSize {
    // Only creature types are printed, and every creature row sets sprite3d.w.
    const e = CATALOG_BY_ID[typeId], n = e.footprint[0], pw = e.sprite3d.w!, ph = e.sprite3d.height * 1.5;
    return { n, pw, ph, w: Math.max(n, pw), h: 2 * SB_TAB + 2 * ph };
  }
  /** The standees to print for a level. counts maps a creature type to how many; each takes the next creature of that type in level order, with its side and the number
      a Player copy shows for it (publicNumbers: none for a named creature when named is "nothing"). A creature with no label, and any beyond the creatures there
      (as foes), carry the next free numbers. */
  function standeeItems(level: Level, counts: Record<string, number>, named?: NamedCreatures): StandeeItem[] {
    const items: StandeeItem[] = [], numbers = publicNumbers(level, named);
    for (const typeId of Object.keys(counts)) {
      const objs = level.objects.filter((o) => o.typeId === typeId);
      let top = Math.max(0, ...objs.map((o) => numbers.get(o) || 0));
      for (let i = 0; i < Math.max(0, Math.floor(counts[typeId])); i++) {
        const o = objs[i], s = o && o.props && o.props.side, mine = o ? numbers.get(o) : undefined;
        items.push({ typeId, side: s === "ally" || s === "neutral" ? s : "foe", number: mine !== undefined ? mine : ++top });
      }
    }
    return items;
  }
  /** Where each standee goes: pages of rows, tallest first, as { item, x, y, w, h } in inches from the sheet's top left. */
  function standeeLayout(items: StandeeItem[], paper: string): PlacedStandee[][] {
    const sheet = PAPERS[paper] || PAPERS.letter, PW = sheet.w / PRINT_DPI, PH = sheet.h / PRINT_DPI;
    const list = items.map((item) => Object.assign({ item }, standeeSize(item.typeId))).sort((a, b) => b.h - a.h);
    const pages: PlacedStandee[][] = [[]]; let x = SB_MARGIN, y = SB_MARGIN, rowH = 0;
    for (const s of list) {
      if (x > SB_MARGIN && x + s.w > PW - SB_MARGIN) { x = SB_MARGIN; y += rowH + SB_GUTTER; rowH = 0; }
      if (y > SB_MARGIN && y + s.h > PH - SB_MARGIN - 0.2) { pages.push([]); x = SB_MARGIN; y = SB_MARGIN; rowH = 0; }
      pages[pages.length - 1].push(Object.assign({}, s, { x, y })); x += s.w + SB_GUTTER; rowH = Math.max(rowH, s.h);
    }
    return pages[0].length ? pages : [];
  }
  /** Draw the pages. Each standee is a strip: base tab, a panel with the creature upside down, a dashed fold at the head, the same panel upright, base tab. Folded at the head the two panels stand in a tent, both upright, and the tabs fold under to make the base. Solid lines are cuts, dashed lines are folds. The pictures come from Raycaster.drawSprite, so they are the first-person drawing and nothing is added to the sprite cache. */
  function standeePages(items: StandeeItem[], paper: string): HTMLCanvasElement[] {
    const sheet = PAPERS[paper] || PAPERS.letter, D = PRINT_DPI, layout = standeeLayout(items, paper);
    return layout.map((placed, pi) => {
      const cv = document.createElement("canvas"); cv.width = sheet.w; cv.height = sheet.h;
      // A fresh canvas always gives a 2D context.
      const c = cv.getContext("2d")!; c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height);
      for (const s of placed) {
        const { item, x, y, n, pw, ph, w } = s, cx = (x + w / 2) * D, tw = n * D, pwp = pw * D, php = ph * D, tab = SB_TAB * D;
        const rows = [[0, tab, tw], [tab, tab + php, pwp], [tab + php, tab + 2 * php, pwp], [tab + 2 * php, 2 * tab + 2 * php, tw]], top = y * D;
        c.save(); c.translate(0, top);
        // the two panels: the upper one upside down (its feet are at the upper tab), the lower one upright
        c.save(); c.translate(cx, rows[1][0] + php / 2); c.rotate(Math.PI); c.translate(-pwp / 2, -php / 2); Raycaster.drawSprite(c, item.typeId, pwp, php); c.restore();
        c.save(); c.translate(cx - pwp / 2, rows[2][0]); Raycaster.drawSprite(c, item.typeId, pwp, php); c.restore();
        // the base tabs: the side colour as a band along the outer edge, then the creature's number, if it has one. The upper tab is turned so it reads upright once folded.
        const band = tab * 0.34, col = SIDE_COLORS[item.side];
        for (const [i, flip] of [[0, true], [3, false]] as [number, boolean][]) {
          c.save(); c.translate(cx, rows[i][0] + tab / 2); if (flip) c.rotate(Math.PI);
          c.fillStyle = col; c.fillRect(-tw / 2, tab / 2 - band, tw, band);
          if (item.side !== "foe") { c.strokeStyle = "#fff"; c.lineWidth = band * 0.14; c.setLineDash(item.side === "neutral" ? [band * 0.5, band * 0.35] : []); c.beginPath(); c.moveTo(-tw / 2, tab / 2 - band / 2); c.lineTo(tw / 2, tab / 2 - band / 2); c.stroke(); c.setLineDash([]); }
          c.fillStyle = "#111"; c.font = "700 " + Math.round(tab * 0.5) + "px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
          if (item.number !== null) c.fillText(String(item.number), 0, -band / 2, tw * 0.9);
          c.restore();
        }
        // cut line around the whole strip, then the three folds
        c.strokeStyle = "#000"; c.lineWidth = 3; c.lineJoin = "miter"; c.beginPath();
        rows.forEach(([y0, y1, rw], i) => { if (i === 0) c.moveTo(cx - rw / 2, y0); c.lineTo(cx + rw / 2, y0); c.lineTo(cx + rw / 2, y1); });
        [...rows].reverse().forEach(([y0, y1, rw]) => { c.lineTo(cx - rw / 2, y1); c.lineTo(cx - rw / 2, y0); });
        c.closePath(); c.stroke();
        c.strokeStyle = "#333"; c.lineWidth = 3; c.setLineDash([16, 11]);
        for (let i = 1; i < 4; i++) { const half = Math.min(rows[i - 1][2], rows[i][2]) / 2, fy = rows[i][0]; c.beginPath(); c.moveTo(cx - half, fy); c.lineTo(cx + half, fy); c.stroke(); }
        c.setLineDash([]); c.restore();
      }
      c.fillStyle = "#777"; c.font = "30px sans-serif"; c.textAlign = "left"; c.textBaseline = "alphabetic";
      c.fillText("Five Foot Step creature standees. Page " + (pi + 1) + " of " + layout.length + ". Print at 100% (actual size).", SB_MARGIN * D, sheet.h - 0.18 * D);
      return cv;
    });
  }

  /* Mat references use print pixels throughout. Only the prepared level supplies marks and notes. */
  function colName(index: number): string {
    let name = "";
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name;
    return name;
  }
  function matLevel(level: Level, player: boolean): Level {
    if (player) {
      const view = withoutCovered(playerView(level)); // its objects and their props are copies
      for (const o of view.objects) o.props.trapDC = null; // a trapped chest or web stays in sight; its DC must not
      return view;
    }
    const objects = level.objects.filter((o) => !CATALOG_BY_ID[o.typeId]?.creature);
    return Object.assign({}, level, { objects, cells: level.cells.map((row) => row.slice()) });
  }
  const MAT_MARGIN = SB_MARGIN * PRINT_DPI, MAT_MIN = 0.3 * PRINT_DPI;
  const MAT_LEFT = MAT_MARGIN + 96, MAT_TOP = MAT_MARGIN + 214, MAT_LINE = 49;
  const MAT_TINTS = ["#d0d0d0", "#d8d8d8", "#e0e0e0", "#e8e8e8", "#f0f0f0", "#f7f7f7"];
  const MAT_FAMILIES: Record<string, string> = { hazard: "triangle", light: "diamond", marker: "square", connector: "square" };
  const MAT_EDGES: Record<string, [string, string]> = { wall: ["", "Wall"], wood: ["D", "Wood door"], iron: ["I", "Iron door"], double: ["DD", "Double door"],
    portcullis: ["#", "Portcullis"], barred: ["=", "Barred door"], curtain: ["~", "Curtain"], archway: ["∩", "Archway"], gate: ["G", "Wooden gate"], iron_gate: ["IG", "Iron gate"],
    window: ["W", "Window"], slit: ["WS", "Arrow slit"], stained: ["WG", "Stained glass"], secret: ["S", "Secret door"] };
  function matEdge(e: Edge) {
    if (isFence(e)) return { mark: e.variant![0].toUpperCase(), name: FENCES[e.variant!], low: true }; // F, R and H
    const door = e.type === "door", key = door ? (DOOR_VARIANTS.includes(e.variant!) ? e.variant! : "wood")
      : e.type === "window" && WINDOW_VARIANTS.includes(e.variant!) ? e.variant! : e.type;
    const [mark, name] = MAT_EDGES[key] || MAT_EDGES.wall, low = isGate(e);
    if (door && e.state === "locked") return { mark: mark + "L", name: "Locked " + name.toLowerCase(), low };
    if (door && e.state === "open" && key !== "archway") return { mark: mark + "′", name: "Open " + name.toLowerCase(), low };
    return { mark, name, low };
  }
  function matTint(id: string) {
    const terrain = TERRAIN_BY_ID[id], rgb = parseInt((terrain?.color || "#999999").slice(1), 16);
    const grey = 0.2126 * (rgb >> 16) + 0.7152 * ((rgb >> 8) & 255) + 0.0722 * (rgb & 255);
    return MAT_TINTS[Math.min(5, Math.floor(grey * 6 / 256))];
  }
  function matObjectKeys(level: Level) {
    const keys = new Map<string, MatKey>(), groups = new Map<string, MatKey[]>();
    for (const o of level.objects) {
      if (keys.has(o.typeId)) continue;
      const e = CATALOG_BY_ID[o.typeId], name = e?.name || o.typeId;
      const shape = MAT_FAMILIES[e?.connector ? "connector" : e?.category] || "circle";
      const mark = name.charAt(0).toUpperCase() || "?", key = { name, shape, mark };
      keys.set(o.typeId, key);
      const family = shape + mark;
      if (!groups.has(family)) groups.set(family, []);
      groups.get(family)!.push(key);
    }
    for (const group of groups.values()) if (group.length > 1) group.forEach((key, i) => { key.mark += i + 1; });
    return keys;
  }
  const matCoord = (x: number, y: number) => colName(x) + (y + 1);
  const matShort = (str: string) => {
    const s = String(str).replace(/\s+/g, " ").trim();
    return s.length > 55 ? s.slice(0, 54) + "…" : s;
  };

  // Each section owns its key. Border edges belong on both sheets when a cut runs along the edge.
  function matSection(level: Level, bounds: MatBounds, edgeIndex: Map<number, MatSymbol>, objects: MapObject[], keys: Map<string, MatKey>): MatSection {
    const { x, y, w, h } = bounds, marks: MatEdgeMark[] = [], walls: MatEdgeMark[] = [], notes: MatLine[] = [], badges = new Map<string, { x: number; y: number; id: number }>();
    const swatches = new Map<string, string[]>(), symbols = new Map<string, MatSymbol>(), tintById = new Map<string, string>();
    const edge = (cx: number, cy: number, side: EdgeSide, floor: Cell | null | undefined, neighbour: Cell | null | undefined) => {
      const explicit = edgeIndex.get((cy * (level.width + 1) + cx) * 2 + (side === "w" ? 1 : 0));
      if (!explicit && !!floor === !!neighbour) return;
      // On a level with open edges, where nobody drew anything the floor ends in a drop. out: the side with no floor, -1 above or left of the line.
      const symbol = explicit || (level.lighting.openEdges === true ? MAT_DROP : MAT_WALL), item: MatEdgeMark = { x: cx - x, y: cy - y, side, symbol };
      if (symbol === MAT_DROP) item.out = level.cells[cy]?.[cx] ? -1 : 1;
      (symbol.mark ? marks : walls).push(item);
      symbols.set(symbol.name, symbol);
    };
    const note = (cx: number, cy: number, text: string, dest?: string | null) => {
      const id = notes.length + 1, pos = matCoord(cx, cy);
      if (!badges.has(pos)) badges.set(pos, { x: cx - x, y: cy - y, id });
      notes.push({ name: id + ". " + pos + "  " + matShort(text), dest });
    };
    for (let cy = y; cy < y + h; cy++) for (let cx = x; cx < x + w; cx++) {
      const row = level.cells[cy], cell = row[cx];
      edge(cx, cy, "n", cell, level.cells[cy - 1]?.[cx]);
      edge(cx, cy, "w", cell, row[cx - 1]);
      if (cx === x + w - 1) edge(cx + 1, cy, "w", cell, row[cx + 1]);
      if (cy === y + h - 1) edge(cx, cy + 1, "n", cell, level.cells[cy + 1]?.[cx]);
      if (!cell) continue;
      const id = cell.terrainId;
      if (!tintById.has(id)) {
        const tint = matTint(id);
        tintById.set(id, tint);
        if (!swatches.has(tint)) swatches.set(tint, []);
        swatches.get(tint)!.push(TERRAIN_BY_ID[id]?.name || id);
      }
      if (cell.difficult) symbols.set("difficult", { hatch: true, name: "Difficult ground" });
      if (cell.note) note(cx, cy, cell.note);
    }
    const occupants = new Map<string, MatOccupant>(), footprints: MatBounds[] = [];
    for (const o of objects) {
      const [ow, oh] = effSize(o), cx = Math.max(x, o.x), cy = Math.max(y, o.y);
      if (cx >= Math.min(x + w, o.x + ow) || cy >= Math.min(y + h, o.y + oh)) continue;
      if (ow > 1 || oh > 1) footprints.push({ x: o.x - x, y: o.y - y, w: ow, h: oh });
      // Repeat the key mark at the first visible square when the rest is on another sheet.
      const key = keys.get(o.typeId)!, pos = matCoord(cx, cy);
      symbols.set("object-" + o.typeId, key);
      if (!occupants.has(pos)) occupants.set(pos, { x: cx - x, y: cy - y, keys: [] });
      occupants.get(pos)!.keys.push(key);
      if (o.props?.label) note(cx, cy, o.props.label);
      if (o.props?.trapDC != null) note(cx, cy, key.name + " DC " + o.props.trapDC);
      if (isConnector(o) && o.props?.linkedLevelId) note(cx, cy, key.name, o.props.linkedLevelId);
    }
    const hedge = symbols.get(FENCES.hedge); // the library has a Hedge too, which fills squares: with both on one sheet the key says which is which
    if (hedge && symbols.has("object-hedge")) symbols.set(FENCES.hedge, { ...hedge, name: "Hedge between squares" });
    for (const p of occupants.values()) if (p.keys.length > 2) note(x + p.x, y + p.y, p.keys.map((k) => k.name).join(", "));
    const legend: MatSymbol[] = [];
    for (const [tint, names] of swatches) {
      let line = "";
      for (const name of names) {
        if (line && line.length + name.length > 28) { legend.push({ tint, name: line }); line = ""; }
        line += (line ? ", " : "") + name;
      }
      legend.push({ tint, name: line });
    }
    legend.push(...symbols.values());
    return Object.assign({}, bounds, { walls, marks, notes, legend, badges, occupants, footprints, tintById });
  }
  const MAT_WALL = { mark: "", name: "Wall" }, MAT_DROP: MatSymbol = { mark: "", name: "Drop", drop: true };
  function matLayout(level: Level, paper: string): MatLayoutSelf {
    const sheet = PAPERS[paper] || PAPERS.letter, width = sheet.w - MAT_MARGIN - MAT_LEFT - 12;
    const bottom = sheet.h - MAT_MARGIN - 66, room = bottom - MAT_TOP - 102;
    const edgeIndex = new Map<number, MatSymbol>(), keys = matObjectKeys(level);
    for (const e of level.edges) edgeIndex.set((e.y * (level.width + 1) + e.x) * 2 + (e.side === "w" ? 1 : 0), matEdge(e));
    const section = (bounds: MatBounds) => matSection(level, bounds, edgeIndex, level.objects, keys);
    const maxCols = Math.floor(width / MAT_MIN), maxRows = Math.floor((room - MAT_LINE * 4) / MAT_MIN);
    let cell = MAT_MIN, sections: MatSection[] = [];
    if (level.width <= maxCols && level.height * MAT_MIN <= room) {
      const s = section({ x: 0, y: 0, w: level.width, h: level.height });
      const rows = Math.ceil((s.legend.length + s.notes.length) / 3);
      const fit = Math.floor(Math.min(width / s.w, (room - rows * MAT_LINE) / s.h));
      if (fit >= MAT_MIN) { cell = fit; sections = [s]; }
    }
    if (!sections.length) {
      const nx = Math.ceil(level.width / maxCols), ny = Math.ceil(level.height / maxRows);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const x = Math.floor(level.width * i / nx), y = Math.floor(level.height * j / ny);
        sections.push(section({ x, y, w: Math.floor(level.width * (i + 1) / nx) - x, h: Math.floor(level.height * (j + 1) / ny) - y }));
      }
    }
    if (sections.length > 1) {
      const fits = sections.map((s) => {
        const rows = Math.ceil((s.legend.length + s.notes.length) / 3);
        return Math.floor(Math.min(width / s.w, (room - rows * MAT_LINE) / s.h));
      });
      cell = Math.max(MAT_MIN, Math.min(...fits));
    }
    const pages: MatPage[] = [];
    sections.forEach((s, index) => {
      let offset = 0;
      const n = s.legend.length + s.notes.length;
      do {
        const grid = offset === 0, top = MAT_TOP + (grid ? cell * s.h : 0) + 80;
        const capacity = 3 * Math.max(1, Math.floor((bottom - top) / MAT_LINE));
        pages.push({ section: index, grid, top, offset, end: Math.min(n, offset + capacity) });
        offset += capacity;
      } while (offset < n);
    });
    return { sheet, cell, sections, pages, count: pages.length };
  }

  function matPageFrame(c: CanvasRenderingContext2D, sheet: PaperSheet, title: string, subtitle: string, footer = "Print at 100% (actual size). This sheet is not to scale.") {
    const x = MAT_MARGIN, width = sheet.w - 2 * x;
    c.fillStyle = "#161616"; c.font = "bold 65px serif"; c.fillText(title, x, x + 51, width);
    c.font = "33px sans-serif"; c.fillText(subtitle, x, x + 114, width);
    c.fillStyle = "#555"; c.font = "31px sans-serif"; c.fillText(footer, x, sheet.h - MAT_MARGIN, width);
  }
  function matMark(c: CanvasRenderingContext2D, key: Partial<MatSymbol>, x: number, y: number, size: number) {
    c.save(); c.translate(x, y); c.scale(size, size);
    c.lineWidth = 0.065; c.strokeStyle = "#222"; c.fillStyle = "white"; c.beginPath();
    if (key.tint) { c.fillStyle = key.tint; c.rect(-0.53, -0.4, 1.06, 0.8); }
    else if (key.hatch) {
      c.moveTo(-0.48, 0.23); c.lineTo(-0.12, -0.23); c.moveTo(-0.18, 0.23); c.lineTo(0.18, -0.23);
    } else if (key.drop) { // a thin line with ticks, as on the sheet
      c.moveTo(-0.59, -0.2); c.lineTo(0.59, -0.2);
      for (const t of [-0.39, 0, 0.39]) { c.moveTo(t, -0.2); c.lineTo(t, 0.3); }
    } else if (key.shape === "triangle") {
      c.moveTo(0, -0.64); c.lineTo(0.65, 0.48); c.lineTo(-0.65, 0.48); c.closePath();
    } else if (key.shape === "diamond") {
      c.moveTo(0, -0.64); c.lineTo(0.66, 0); c.lineTo(0, 0.64); c.lineTo(-0.66, 0); c.closePath();
    } else if (key.shape === "circle") c.arc(0, 0, 0.53, 0, Math.PI * 2);
    else if (key.shape || key.mark) c.rect(-0.59, -0.4, 1.18, 0.8);
    else { c.lineWidth = 0.18; c.moveTo(-0.59, 0); c.lineTo(0.59, 0); }
    const edge = key.mark && !key.shape;
    if (edge) c.fillStyle = "#222";
    c.fill(); c.stroke();
    if (key.mark) {
      c.fillStyle = edge ? "white" : "#111"; c.textAlign = "center"; c.textBaseline = "middle";
      c.font = key.shape === "triangle" ? "bold 0.48px sans-serif" : "bold 0.65px sans-serif";
      c.fillText(key.mark, 0, key.shape === "triangle" ? 0.14 : 0.03, 0.93);
    }
    c.restore();
  }
  function drawMatGrid(c: CanvasRenderingContext2D, level: Level, s: MatSection, cell: number) {
    const left = MAT_LEFT, top = MAT_TOP;
    c.save(); c.translate(left, top);
    c.font = "bold 32px sans-serif"; c.fillStyle = "#333"; c.textAlign = "center";
    for (let x = 0; x < s.w; x++) c.fillText(colName(s.x + x), (x + 0.5) * cell, -25);
    c.textAlign = "right"; c.textBaseline = "middle";
    // With open edges a drop on the left edge ticks toward the row numbers, so they stand a tick further out.
    const tick = Math.min(18, cell * 0.16), numbers = level.lighting.openEdges === true ? -24 - tick : -24;
    // @ts-expect-error fillText takes text, and the canvas turns the row number into its digits.
    for (let y = 0; y < s.h; y++) c.fillText(s.y + y + 1, numbers, (y + 0.5) * cell);
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      const tile = level.cells[s.y + y][s.x + x];
      if (!tile) continue;
      // matSection records a tint for every terrain id it meets in its bounds.
      c.fillStyle = s.tintById.get(tile.terrainId)!; c.fillRect(x * cell, y * cell, cell, cell);
      if (tile.difficult) matMark(c, { hatch: true }, (x + 0.24) * cell, (y + 0.78) * cell, 36);
    }
    // One lightly hatched outline per object. Clip at the paper cut without inventing an end there.
    c.save(); c.beginPath(); c.rect(0, 0, s.w * cell, s.h * cell); c.clip();
    for (const f of s.footprints) {
      const inset = cell * 0.09, x = f.x * cell + inset, y = f.y * cell + inset;
      const w = f.w * cell - 2 * inset, h = f.h * cell - 2 * inset;
      c.save(); c.translate(x, y); c.strokeStyle = "#777"; c.lineWidth = 3;
      c.strokeRect(0, 0, w, h); c.beginPath(); c.rect(0, 0, w, h); c.clip();
      c.strokeStyle = "#b2b2b2"; c.lineWidth = 2; c.beginPath();
      for (let dx = -h; dx < w; dx += cell * 0.34) { c.moveTo(dx, h); c.lineTo(dx + h, 0); }
      c.stroke(); c.restore();
    }
    c.restore();
    c.strokeStyle = "#aaa"; c.lineWidth = 1.8; c.beginPath();
    for (let x = 0; x <= s.w; x++) { c.moveTo(x * cell, 0); c.lineTo(x * cell, s.h * cell); }
    for (let y = 0; y <= s.h; y++) { c.moveTo(0, y * cell); c.lineTo(s.w * cell, y * cell); }
    c.stroke();
    c.strokeStyle = "#161616";
    // A drop is a thin line with short ticks into the empty side, under the walls, so that a wall covers the end of a drop that meets it.
    c.lineWidth = 3; c.lineCap = "square"; c.beginPath();
    const across = new Set(s.walls.filter((e) => e.symbol.drop && e.side === "n").map((e) => e.x + "," + e.y));
    for (const e of s.walls) if (e.symbol.drop) {
      const north = e.side === "n", x = e.x * cell, y = e.y * cell, out = e.out! * tick;
      c.moveTo(x, y); c.lineTo(north ? x + cell : x, north ? y : y + cell);
      for (const t of [1 / 6, 1 / 2, 5 / 6]) {
        // At a corner where both edges tick into one square, the two nearest ticks would close a little box, so the upright edge gives up its one.
        if (!north && t !== 1 / 2 && across.has((e.x + (e.out! > 0 ? 0 : -1)) + "," + (e.y + (t > 1 / 2 ? 1 : 0)))) continue;
        const tx = north ? x + t * cell : x, ty = north ? y : y + t * cell; c.moveTo(tx, ty); c.lineTo(north ? tx : tx + out, north ? ty + out : ty);
      }
    }
    c.stroke();
    for (const low of [true, false]) {
      c.lineWidth = low ? 4 : 8; c.lineCap = low ? "butt" : "square"; c.setLineDash(low ? [cell / 10, cell / 10] : []); c.beginPath();
      for (const list of [s.walls, s.marks]) for (const e of list) if (!!e.symbol.low === low && !e.symbol.drop) {
        // @ts-expect-error a boolean added to a number is 1 or 0: the edge runs one cell along its side.
        c.moveTo(e.x * cell, e.y * cell); c.lineTo((e.x + (e.side === "n")) * cell, (e.y + (e.side === "w")) * cell);
      }
      c.stroke();
    }
    for (const e of s.marks) matMark(c, e.symbol, (e.x + (e.side === "n" ? 0.5 : 0)) * cell, (e.y + (e.side === "w" ? 0.5 : 0)) * cell, Math.min(55, cell * 0.39));
    for (const { x, y, keys } of s.occupants.values()) {
      keys.slice(0, 2).forEach((key, i) => matMark(c, key, (x + (keys.length === 1 ? 0.5 : 0.28 + i * 0.44)) * cell,
        (y + 0.5) * cell, Math.min(76, cell * (keys.length === 1 ? 0.55 : 0.33))));
    }
    c.font = "bold 26px sans-serif"; c.fillStyle = "#161616"; c.textAlign = "right";
    // @ts-expect-error fillText takes text, and the canvas turns the note number into its digits.
    for (const b of s.badges.values()) c.fillText(b.id, (b.x + 1) * cell - 6, (b.y + 0.22) * cell);
    c.restore();
  }
  // map supplies display names only. A Player handout never draws a name from the map or its levels.
  function drawMatPage(level: Level, layout: MatLayoutSelf, index: number, map: MatTitles, levelIndex: number, player: boolean): HTMLCanvasElement {
    const { sheet, cell, sections, pages } = layout, p = pages[index], s = sections[p.section];
    const cv = document.createElement("canvas"); cv.width = sheet.w; cv.height = sheet.h;
    // A fresh canvas always gives a 2D context.
    const c = cv.getContext("2d")!; c.fillStyle = "white"; c.fillRect(0, 0, cv.width, cv.height);
    const title = player ? "Player copy, level " + (levelIndex + 1) + " of " + map.levels.length : map.name + "  /  " + level.name + "  ·  DM copy";
    const cols = s.w === 1 ? "Column " + colName(s.x) : "Columns " + colName(s.x) + "–" + colName(s.x + s.w - 1);
    const rows = s.h === 1 ? "Row " + (s.y + 1) : "Rows " + (s.y + 1) + "–" + (s.y + s.h);
    const section = sections.length > 1 ? "Section " + (p.section + 1) + " of " + sections.length + "   ·   " : "";
    matPageFrame(c, sheet, title, section + cols + "   ·   " + rows + (p.grid ? "" : "   ·   Key continued"));
    if (p.grid) drawMatGrid(c, level, s, cell);
    const width = (sheet.w - 2 * MAT_MARGIN) / 3;
    c.fillStyle = "#222"; c.font = "bold 34px sans-serif";
    c.fillText(p.end ? "Map key" : "Empty grid", MAT_MARGIN, p.top);
    for (let j = p.offset; j < p.end; j++) {
      const row = j < s.legend.length ? s.legend[j] : s.notes[j - s.legend.length];
      const k = j - p.offset, x = MAT_MARGIN + k % 3 * width, y = p.top + (1 + Math.floor(k / 3)) * MAT_LINE;
      let name = row.name;
      if (row.dest) {
        const target = map.levels.find((l) => l.id === row.dest);
        if (target && !player) name += " → " + matShort(target.name);
        if (target && player && !/stairs (up|down)$/i.test(name) && target.elevation !== level.elevation) name += target.elevation > level.elevation ? " up" : " down";
      }
      const symbol = j < s.legend.length;
      if (symbol) matMark(c, row, x + 25, y - 9, 35);
      c.fillStyle = "#222"; c.font = "32px sans-serif"; c.fillText(name, x + (symbol ? 58 : 0), y, width - (symbol ? 78 : 18));
    }
    return cv;
  }
  function matPages(map: GridMap, levelIndex: number, player: boolean, paper: string) {
    const level = matLevel(map.levels[levelIndex], player), layout = matLayout(level, paper);
    const titles = { name: map.name, levels: map.levels.map(({ id, name, elevation }) => ({ id, name, elevation })) };
    return { count: layout.count, layout, draw: (i: number) => drawMatPage(level, layout, i, titles, levelIndex, player) };
  }

  return { init, save, whyNoFile, exportPng, noteChange: () => markDirty(), pickFile, loadText, openFile, watchFiles, markClean, flushAutosave, whenSafe, autosaveFailing: () => autosaveFailing, mapArrived, openEarlier, openMapFate, letGo: () => Keeper.letGo(), peekAutosave, restoreAutosave, selfCheck, toJSON, fileName, isDirty: () => dirty,
    clearPrintPages, printPages, savePages, standeeItems, standeeLayout, standeePages, standeeSize,
    colName, matLevel, matLayout, matPages, drawMatPage, matPageFrame };
})();

/* ======================================================================
   BOOT
   ====================================================================== */
/** The parts of the app that open start-up links, and the keys each owns. The editor owns the generated-map links and the map links (key map); an optional part (the accounts plan, proposed) adds its own entry. */
const LINK_CLAIMANTS: readonly LinkClaimant[] = [{ name: "map", keys: ["v", "s", "seed", "w", "h", "l", "d", "z", "map"] }];
/** What a start-up link says, as the editor reads it today: a link of the map's keys, or one nobody owns, goes to decodeLink, which names what is wrong with it. */
function decodeStartupLink(raw: string): LinkDecoded {
  const route = routeStartupLink(raw, LINK_CLAIMANTS);
  return Generators.decodeLink(route.kind === "none" ? raw : route.raw);
}
/** A link that has been read: a seed link names the map to generate, and a map link carries the map itself. */
type LinkRead = LinkDecoded | MapLinkDecoded;
type LinkOpened = Extract<LinkRead, { ok: true }>;
/** Open the map a decoded share link stands for. The link text came from a stranger, so nothing from it is ever read as HTML: names and seeds only reach textContent. */
function openSharedLink(res: LinkOpened, keepOpenMap?: boolean, openAnyway?: boolean) {
  // When the browser cannot keep the open map, ask again, and say so. This link was chosen, so during the wait only a later link that reads well overtakes it.
  const mine = goodArrivals;
  if (!openAnyway) { IO.whenSafe(() => showSharedMap(res, true, keepOpenMap), () => askToOpenLink(res, keepOpenMap), keepOpenMap, () => mine === goodArrivals); return; }
  const kept = IO.flushAutosave(keepOpenMap); // try once more; the DM's answer still stands
  IO.letGo();
  showSharedMap(res, kept, keepOpenMap);
}
/** kept: the browser has a copy of the map this one replaces. */
function showSharedMap(res: LinkOpened, kept: boolean, keepOpenMap?: boolean) {
  // At start no map is open yet, so the previous map is the one in the autosave. Home lists that one too, whether the store has it or not, and
  // Continue stops leading to it at the first edit of the shared map.
  const auto = kept ? IO.peekAutosave() : null, fate = keepOpenMap && kept ? IO.openMapFate() : null;
  const back = fate === "kept" || (auto && keepOpenMap === undefined) ? "Home" : auto && fate === "lost" && auto.raw === IO.toJSON(Editor.state.map) ? "Pick a setting, then Continue" : null;
  Editor.setMap("map" in res ? res.map : Generators.mapFromLink(res.params));
  IO.mapArrived("link");
  if (!("map" in res)) UI.rememberGen(res.params);
  IO.markClean("Opened from a shared link");
  const name = Editor.state.map.name; // a players' link gives every map the name "Shared map", which the sentence says already
  UI.toast("Opened the shared map" + (name === "Shared map" ? "" : " “" + name + "”") + ". Press Tab on the map to walk it." + (back ? " Your previous map is still available: choose File, then " + back + "." : ""));
  if ("map" in res) { if (res.warnings.length) UI.toast(res.warnings.slice(0, 3).join(" "), "warn"); }
  else if (!res.versionMatches) UI.toast("This link was made with an older version of the generator, so the map may differ from what the sender saw.", "warn");
}
/** While the mat sheet window draws, no other window opens, so a question asked then would be lost, and the address is cleared already. True when it is
    drawing: then() runs once the drawing has ended, well or not, and its window is closed. */
function waitForDrawing(then: () => void): boolean {
  const root = document.getElementById("modalRoot")!, drawing = () => !!root.querySelector(".mat-dialog[data-drawing]");
  if (!drawing()) return false;
  const watch = new window.MutationObserver(() => { if (!drawing()) { watch.disconnect(); then(); } });
  watch.observe(root, { subtree: true, childList: true, attributeFilter: ["data-drawing"] });
  return true;
}
/** Ask before a link replaces a map the browser could not keep. */
function askToOpenLink(res: LinkOpened, keepOpenMap?: boolean) {
  const last = stillLast();
  if (waitForDrawing(() => { if (last()) askToOpenLink(res, keepOpenMap); })) return;
  closeLinkQuestion = UI.askToReplace("The shared map", "Open anyway", () => openSharedLink(res, keepOpenMap, true));
}
/** How many links have arrived in the open tab, and how many of them read well. Only the last link counts, but a damaged one takes back no "Open it". */
let arrivals = 0, goodArrivals = 0;
/** For what a link does after a wait: true while no later link has arrived. */
function stillLast() { const mine = arrivals; return () => mine === arrivals; }
/** Closes the question that a link asked last, when it is still on screen, and nothing else. */
let closeLinkQuestion: (() => void) | null = null;
/** A link pasted into a tab that is already open arrives through the platform's onArrive (the web: a hash change), not a page load. The map can be
    edited while a map link is read, so what to keep of it is decided only afterwards. The question of an earlier link closes at once, whatever the
    new one turns out to be, and an earlier link that is still being read, or waits for the browser to keep the map before its question, asks nothing
    afterwards. */
function onLinkArrive(raw: string) {
  arrivals++;
  if (closeLinkQuestion) closeLinkQuestion();
  platform.startupLink.clear();
  if (!isMapLink(raw)) { openArrived(decodeStartupLink(raw)); return; }
  const last = stillLast();
  void decodeMapLink(raw).then((res) => { if (last()) openArrived(res); });
}
function openArrived(res: LinkRead) {
  if (!res.ok) { UI.toast("Could not open that link: " + res.reason + ".", "error"); return; }
  goodArrivals++;
  if (closeLinkQuestion) closeLinkQuestion(); // an earlier link that was answered can have asked again while this one was being read
  offerLink(res, stillLast());
}
/** Ask whether to open a link that reads well. last: false once a later link has arrived. */
function offerLink(res: LinkOpened, last: () => boolean) {
  // What becomes of the open map is decided when the question can be shown, which during a mat sheet is later.
  const later = () => { if (last()) offerLink(res, last); };
  if (waitForDrawing(later)) return;
  // A map that was just created, loaded or restored is clean, so it was never autosaved. Write it now (the untouched start-up map is the one exception: it is blank, and writing it would replace a real earlier autosave).
  const keep = !(Editor.state.map === startupMap && !IO.isDirty());
  if (keep && IO.autosaveFailing()) { askToOpenLink(res, keep); return; } // already known, so do not promise a copy first
  IO.whenSafe(() => { if (waitForDrawing(later)) return; const fate = IO.openMapFate(); closeLinkQuestion = UI.confirmBox("Open the shared map?", "It replaces the map you have open" + (fate === "kept" ? ". Yours stays in this browser: to go back to it, choose File, then\u00a0Home." : fate === "unchanged" ? ", which you have not changed." : ". Save yours to a file first if you want to keep it."), "Open it", () => openSharedLink(res, keep)); }, () => askToOpenLink(res, keep), false, last);
}
let startupMap: GridMap | null = null; // the blank map start() makes when nothing else was opened or restored
/** Read the map link the page was opened with. Nothing of the editor is set up yet, so meanwhile nothing can be edited, replaced or saved, and no window
    comes up. The platform holds a link that arrives during the wait, and only the last one counts. */
async function readStartLink(raw: string): Promise<LinkRead> {
  for (;;) {
    const res = isMapLink(raw) ? await decodeMapLink(raw) : decodeStartupLink(raw);
    const later = platform.startupLink.take();
    if (later === null) return res;
    raw = later;
  }
}
function start(saved?: SavedState): void {
  const startLink = platform.startupLink.pending();
  // No optional part exists to claim a link the editor cannot open, so the editor takes it, boot() shows the reason, and the address is cleared.
  if (startLink) platform.startupLink.take();
  // A seed link is read at once. A map link is read first, because the browser takes a moment to unpack it.
  if (startLink && isMapLink(startLink)) void readStartLink(startLink).then((res) => boot(saved, res));
  else boot(saved, startLink ? decodeStartupLink(startLink) : null);
}
/** Set the editor up and choose its first map. link: what the start-up link said, or null when there was none. */
function boot(saved: SavedState | undefined, link: LinkRead | null): void {
  UI.init();
  Editor.init(document.getElementById("cv") as HTMLCanvasElement);
  IO.init();
  let opened = false, badLink: string | null = null;
  if (link) { if (link.ok) { openSharedLink(link); opened = true; } else badLink = link.reason; }
  // A file the app was opened with ("Open with" on a desktop, never on the web) waits in the platform until start() takes it, right after the link: a map start() chooses here
  // can then never be replaced by a file that arrives later. The link wins when both arrive, and the file says so instead of vanishing.
  const held = platform.files.takeHeld();
  if (held) {
    if (opened) UI.toast("Opened the shared link. The file " + held.name + " was not opened: choose File, then Open to load it.", "warn");
    else opened = IO.openFile(held);
  }
  let restored = false;
  if (!opened && saved && saved.map) { // a republish while the page was open: carry the working map across
    try { Editor.setMap(migrate(saved.map)); IO.mapArrived("restored"); IO.markClean("Restored"); restored = true; } catch (e) { restored = false; }
  }
  if (!opened && !restored) {
    Editor.setMap(makeMap({ settingId: "dungeon" }));
    startupMap = Editor.state.map;
    IO.markClean("New map");
    UI.openNewMap(true);
  }
  if (badLink) UI.toast("Could not open that link: " + badLink + ". Starting a new map\u00a0instead.", "error");
  IO.watchFiles(); // after the map above is chosen: a file dropped from now on opens like a File, Open
  UI.focusMap(); // does nothing while the new-map dialog is open; closing it hands the keyboard to the map
  platform.startupLink.take(); // the start-up link was handled above; taking it before onArrive means a held link reaches the handler only if it arrived after
  platform.startupLink.onArrive(onLinkArrive);
  const hot = window.claude && window.claude.hot;
  if (hot && typeof hot.snapshot === "function") { try { hot.snapshot(() => ({ map: serialize(Editor.state.map) })); } catch (e) { /* optional */ } }
}

export { IO, start };
