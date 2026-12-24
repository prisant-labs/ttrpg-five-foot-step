// The desktop adapter's stub (stage R1.7, L4). It implements the whole Platform interface (src/platform/types.ts) for the desktop app of Run 3
// (not approved), with no host behind it yet: the shell, the file dialogs and the deep links are Run 3's work. Where the host would answer, this
// stub answers what the interface allows for "not available" (a save resolves unavailable, a window or an outside link is refused), and the
// stores keep their values in memory. It touches no browser API, so the guard (npm run check:deps) needs no exemption for it beyond src/platform/.
// src/platform/index.ts picks this adapter or the web one at build time; a web build drops this file, and the bundle search in docs/TESTING.md
// looks for DESKTOP_STUB_MARKER to prove it.
import { copyId, keptPut, newestFirst } from "./kept-rule";
import type { KeptMap, KeptMaps, Platform, PrefKey, StorageKey, SyncSlot, SyncStore, WatchedSlot } from "./types";

/** The one string that identifies this adapter in a bundle. A web build must not contain it. */
export const DESKTOP_STUB_MARKER = "ffs-desktop-stub";

const AUTOSAVE_KEY = "gridwalk.autosave.v1";
const AUTOSAVE_MARK_KEY = "gridwalk.autosave.kept.v1";
const HANDOFF_KEY = "gridwalk.handoff3d";
const none = () => {};

/** Kept maps in memory, by the same rule as the web's store. */
function memoryKeptMaps(): KeptMaps {
  const maps = new Map<string, KeptMap>();
  return {
    list: async () => [...maps.values()].map(({ doc, ...info }) => info).sort(newestFirst),
    get: async (id) => (maps.has(id) ? { ...maps.get(id)! } : null),
    put: async (draft, expectRev) => {
      const { write, result } = keptPut(maps.get(draft.id) ?? null, draft, expectRev, copyId);
      if (write) maps.set(write.id, write);
      return result;
    },
    remove: async (id, expectRev) => (expectRev === undefined || maps.get(id)?.rev === expectRev) && maps.delete(id),
  };
}

/** A fresh stub with its own empty stores. The app uses createDesktopStub().platform when the build target is "desktop". */
export function createDesktopStub(): Platform {
  const store = new Map<string, string>();
  const slot = (key: StorageKey): SyncSlot => ({
    key,
    read: () => (store.has(key) ? store.get(key)! : null),
    write: (text) => { store.set(key, text); },
  });
  const prefs: SyncStore<PrefKey> = {
    get: (key) => (store.has(key) ? store.get(key)! : null),
    set: (key, value) => { store.set(key, value); },
    remove: (key) => { store.delete(key); },
    onChangedElsewhere: () => none, // one window, so no other window to hear
  };
  const handoff: WatchedSlot = { ...slot(HANDOFF_KEY), onChangedElsewhere: () => none };
  let onArrive: ((raw: string) => void) | null = null;
  return {
    app: { version: "0.0.0-" + DESKTOP_STUB_MARKER, target: "desktop", online: () => true, onOnlineChange: () => none },
    prefs,
    autosave: slot(AUTOSAVE_KEY),
    autosaveMark: slot(AUTOSAVE_MARK_KEY),
    keptMaps: memoryKeptMaps(),
    files: {
      open: () => Promise.resolve(null),
      save: () => Promise.resolve({ status: "unavailable", reason: "no-route" }),
      watchArrivals: () => none,
      takeHeld: () => null,
    },
    birdseye: { handoff, canOpenViewer: () => false, openWindow: () => false },
    clipboard: { writeText: () => Promise.reject(new Error("The desktop stub has no clipboard.")) },
    share: { base: () => ({ url: "https://projects.prisantlabs.com/ttrpg-five-foot-step/", publicSite: true }) },
    startupLink: {
      initial: () => "",
      clear: none,
      pending: () => null,
      take: () => null,
      onArrive: (handler) => { onArrive = handler; return () => { if (onArrive === handler) onArrive = null; }; },
    },
    links: { openExternal: () => false },
    pointerLock: { supported: false },
    fullScreen: { enter: () => Promise.resolve(false), leave: none, onChange: () => none },
  };
}
