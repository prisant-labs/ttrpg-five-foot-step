// The web adapter's storage part (stage R1.7, L1): preferences, the autosave slot and the Bird's-eye hand-over slot over window.localStorage,
// with the same keys and the same encodings the editor and the Bird's-eye page used before they went through the platform layer.
// L2 and L3 add the rest of the web adapter (files, the Bird's-eye window, clipboard, links); L4 makes src/platform/index.ts the build-time choice.
//
// Two rules this file keeps (src/platform/types.ts):
// - window.localStorage is reached inside each call, never at import. In a browser with storage blocked, merely reading window.localStorage
//   throws; today each caller survives that inside its own try/catch, and a reference cached here would break the whole page at load.
// - Nothing here catches. A failed write throws (a full disk gives QuotaExceededError) and the caller decides what that means.
import type { BirdseyeBridge, PrefKey, StorageKey, SyncSlot, SyncStore, Unsubscribe, WatchedSlot } from "./types";

const AUTOSAVE_KEY = "gridwalk.autosave.v1";
const AUTOSAVE_MARK_KEY = "gridwalk.autosave.kept.v1";
const HANDOFF_KEY = "gridwalk.handoff3d";

/** The storage members of the Platform interface that exist at L1. */
interface StoragePlatform {
  readonly prefs: SyncStore<PrefKey>;
  readonly autosave: SyncSlot;
  readonly autosaveMark: SyncSlot;
  readonly birdseye: Pick<BirdseyeBridge, "handoff">;
}

const store = (): Storage => window.localStorage;

/** Call handler for each "storage" event of another window's localStorage, with the event's key (null when the whole store was cleared). */
function watch(handler: (key: string | null) => void): Unsubscribe {
  const listener = (ev: StorageEvent) => {
    let local: Storage | null = null;
    try { local = window.localStorage; } catch (e) { /* storage blocked: no event is ours */ }
    if (!local || ev.storageArea !== local) return;
    handler(ev.key);
  };
  window.addEventListener("storage", listener);
  let on = true;
  return () => { if (on) { on = false; window.removeEventListener("storage", listener); } };
}

const prefs: SyncStore<PrefKey> = {
  get: (key) => store().getItem(key),
  set: (key, value) => { store().setItem(key, value); },
  remove: (key) => { store().removeItem(key); },
  onChangedElsewhere: (handler) => watch((key) => {
    if (key === null) handler(null);
    else if (key.startsWith("gridwalk.") && key !== AUTOSAVE_KEY && key !== AUTOSAVE_MARK_KEY && key !== HANDOFF_KEY) handler(key as PrefKey);
  }),
};

const slot = (key: StorageKey): SyncSlot => ({
  key,
  read: () => store().getItem(key),
  write: (text) => { store().setItem(key, text); },
});

const handoff: WatchedSlot = {
  ...slot(HANDOFF_KEY),
  onChangedElsewhere: (handler) => watch((key) => { if (key === HANDOFF_KEY || key === null) handler(); }),
};

export const webStorage: StoragePlatform = { prefs, autosave: slot(AUTOSAVE_KEY), autosaveMark: slot(AUTOSAVE_MARK_KEY), birdseye: { handoff } };
