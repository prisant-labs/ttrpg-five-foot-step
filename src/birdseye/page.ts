// The page shell: the editor hand-off, the message listener from the editor, and the embed flag.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import { S } from "./context.js";
import { platform } from "../platform/index.js";

/* ======================================================================
   Five Foot Step 3D spike. Reads the editor's map JSON (schema v2) unchanged and
   builds real geometry from it: a floor quad per cell, a thin wall box per
   edge, hinged doors, props from primitives, levels stacked at their true
   elevation. The point is to prove the data model before the phase 2 port.
   ====================================================================== */
export const $ = (id: string): Loose => document.getElementById(id);
// The editor controls layout, level, light, shadows, particles, leave, fly, photo and stop. Only its same-origin frame can drive this page.
// Layout and level choices are accepted even while the 3D library is loading.
S.sideBySide = /[?&]levels=side(&|$)/.test(location.search), S.onLevels = null, S.onLevel = null, S.onKey = null, S.onLeave = null;
export const showLevels = () => { document.body.dataset.levels = S.sideBySide ? "side" : "stacked"; if (S.onLevels) S.onLevels(); };
S.onDiorama = null;
export const handSnapshot = (() => { try { return /[?&]from=editor(&|$)/.test(location.search) ? JSON.parse(platform.birdseye.handoff.read()!) : null; } catch (e) { return null; } })();
const snapIds = (() => { try { return JSON.parse(handSnapshot.json).levels.map((lv?: Loose) => lv.id); } catch (e) { return []; } })();
let choice = 0; // the number of the last level choice that came from the editor

function onMessage(ev: MessageEvent) {
  const d = ev.data;
  if (ev.origin !== location.origin || window.parent === window || ev.source !== window.parent || !d || typeof d !== "object") return;
  if (S.onDiorama) S.onDiorama(d.type);
  if (d.type === "gridwalk:levels" && (d.layout === "stacked" || d.layout === "side")) { S.sideBySide = d.layout === "side"; showLevels(); }
  else if (d.type === "gridwalk:leave") { if (S.onLeave) S.onLeave(d.view); else document.documentElement.classList.add("lift"); } // the editor is going back to its map (the lift backwards)
  else if (d.type === "gridwalk:key") { if (S.onKey) S.onKey(d.key); } // the editor passes L, O and P on when its own controls hold the keyboard (after Refresh)
  else if (d.type === "gridwalk:level") { // by id: the editor's list may have moved on since this page took its snapshot
    if (typeof d.n === "number") choice = d.n;
    const i = typeof d.id === "string" ? snapIds.indexOf(d.id) : d.level;
    if (Number.isInteger(i) && i >= 0) document.body.dataset.level = typeof d.id === "string" ? d.id : ""; // <body data-level> shows the id chosen
    if (Number.isInteger(i) && S.onLevel) S.onLevel(i, true); // -1: a level that this page does not have
  }
}
window.addEventListener("message", onMessage);
/** The messages sent while the 3D code was still arriving (input.ts calls this once every handler is in place). A flight or a photo needs the map, so those are left out. */
export function takeMessages() { const sent = window.early.message || []; window.early.message = null; for (const ev of sent) if (!/fly|photo/.test(ev.data?.type)) onMessage(ev); }
/** Asks the editor to close this view and show its map. */
export const toMap = () => window.parent.postMessage({ type: "ffs-close-3d" }, location.origin);
/** Tells the editor that the walker took the stairs to the level with this id, so that its level button and its map name the level on show. In a tab of its own this page has no editor to tell. */
export const toLevel = (id: string) => { document.body.dataset.level = id; if (window.parent !== window) window.parent.postMessage({ type: "ffs-level", id, n: choice }, location.origin); };
showLevels();
export const embedded = /[?&]embed=1(&|$)/.test(location.search);
if (embedded) document.body.classList.add("embed");
