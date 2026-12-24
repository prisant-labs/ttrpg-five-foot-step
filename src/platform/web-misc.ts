// The web adapter's other parts (stage R1.7, L3): the clipboard, the Bird's-eye window, pointer lock, full screen and the app facts, with today's code
// moved here from src/editor/ui.ts (Copy JSON, Copy link, Ctrl+C, open3dTab, handoff3d's file: check), src/editor/raycaster.ts and
// src/birdseye/input.ts (the pointer-lock calls stay there; this file says whether they work). Rules this file keeps (src/platform/types.ts):
// - The clipboard write and window.open start before the call returns, with no await first (Safari refuses either after an await).
// - writeText never throws: a missing or refused clipboard is a rejected promise, which the editor answers by selecting the text.
// - Nothing touches window at import; each call reaches window inside the call.
import type { AppFacts, BirdseyeBridge, ClipboardWriter, FullScreen, PointerLockFlag, Unsubscribe } from "./types";

/** The app's version, put there by the build (vite.config.ts define, from package.json). A bundle made without it (the contract page) says 0.0.0. */
declare const __APP_VERSION__: string;
const VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.0.0";

export const webClipboard: ClipboardWriter = {
  writeText(text) {
    try { return Promise.resolve(window.navigator.clipboard.writeText(text)); } catch (e) { return Promise.reject(e); }
  },
};

/** The part of the Bird's-eye bridge that is not storage: the window. The hand-over slot is in web-storage.ts. */
export const webBirdseyeWindow: Pick<BirdseyeBridge, "canOpenViewer" | "openWindow"> = {
  // A page opened as a file: address cannot reach the viewer beside it.
  canOpenViewer: () => window.location.protocol !== "file:",
  openWindow(address, name) {
    try { return !!window.open(address, name); } catch (e) { return false; }
  },
};

/** Walk's mouse lock: whether this browser has the call. Read when Walk decides whether to try, never at import. */
export const webPointerLock: PointerLockFlag = {
  get supported() { return typeof HTMLElement !== "undefined" && typeof HTMLElement.prototype.requestPointerLock === "function"; },
};

/** Full screen for TV mode. The request starts inside enter(), because a browser grants it only during a click or a key. */
export const webFullScreen: FullScreen = {
  enter(elementId) {
    try { return Promise.resolve(document.getElementById(elementId)!.requestFullscreen({ navigationUI: "hide" })).then(() => true, () => false); } catch (e) { return Promise.resolve(false); }
  },
  leave() { try { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (e) { /* not in full screen, or this browser has none */ } },
  onChange(handler): Unsubscribe {
    const heard = () => handler(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", heard);
    return () => document.removeEventListener("fullscreenchange", heard);
  },
};

export const webApp: AppFacts = {
  version: VERSION,
  target: "web",
  online: () => window.navigator.onLine !== false,
  onOnlineChange(handler): Unsubscribe {
    const on = () => handler(true), off = () => handler(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    let live = true;
    return () => { if (live) { live = false; window.removeEventListener("online", on); window.removeEventListener("offline", off); } };
  },
};
