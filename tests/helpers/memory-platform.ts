// An in-memory adapter of the platform interface, wrapped in a contract rig (tests/platform-contract.ts). It is the reference the contract is
// written against at L0, before any real adapter exists: it keeps every rule of src/platform/types.ts, so a check that fails here is a wrong
// check, not a wrong adapter. tests/platform-contract.test.ts also breaks copies of it on purpose, to show that each timing and throw rule has a
// check that fails. It runs in Node (Vitest) and in a browser page (e2e/editor-platform-contract.cjs). Nothing in src/ imports it.
// It models the desktop end of the interface where the two ends differ: it remembers where a map was saved (remembersPlaces is true), so the
// handle rules of MapFiles.save are exercised. The web adapter's rig (L1 on) sets remembersPlaces to false.
import { copyId, keptPut, newestFirst } from "../../src/platform/kept-rule";
import type { ContractRig, HostCall, HostCallKind } from "../platform-contract";
import type {
  AppFacts, BirdseyeBridge, ClipboardWriter, FileArrivals, FullScreen, KeptMap, KeptMaps, MapFiles, OpenedFile, OutsideLinks, Platform, PointerLockFlag, PrefKey, SaveOutcome, ShareAddress,
  StartupLinks, StorageKey, SyncSlot, SyncStore, Unsubscribe, WatchedSlot,
} from "../../src/platform/types";

/** The error a full localStorage throws: a DOMException named QuotaExceededError where DOMException exists (browsers, Node 17 and later). */
function quotaError(): Error {
  const message = "The quota has been exceeded.";
  if (typeof DOMException === "function") return new DOMException(message, "QuotaExceededError") as unknown as Error;
  return Object.assign(new Error(message), { name: "QuotaExceededError" });
}

const AUTOSAVE_KEY = "gridwalk.autosave.v1";
const AUTOSAVE_MARK_KEY = "gridwalk.autosave.kept.v1";
const HANDOFF_KEY = "gridwalk.handoff3d";

export function memoryRig(name = "memory"): ContractRig {
  const store = new Map<string, string>();
  const kept = new Map<string, KeptMap>();
  const calls: HostCall[] = [];
  const refused = new Set<HostCallKind>();
  let full = false;
  let nextPick: { name: string; text: string } | null = null;
  let watcher: FileArrivals | null = null;
  let held: OpenedFile[] = [];
  let startLink = "";
  let pendingLink: string | null = null;
  let pendingFromLaunch = false;
  let linkHandler: ((raw: string) => void) | null = null;
  const places = new Map<string, string>();
  let placeCount = 0;
  const handoffHandlers = new Set<() => void>();
  const prefHandlers = new Set<(key: PrefKey | null) => void>();
  const onlineHandlers = new Set<(online: boolean) => void>();
  let online = true;
  let windowOpened = false;
  const fullHandlers = new Set<(on: boolean) => void>();
  let fullOn = false;
  const setFullScreen = (on: boolean) => { if (on !== fullOn) { fullOn = on; for (const h of [...fullHandlers]) h(on); } };

  const record = (kind: HostCallKind, detail: string) => { calls.push({ kind, detail }); };
  function write(key: StorageKey, value: string) {
    if (full) throw quotaError(); // never swallowed: the caller decides what a full disk means
    store.set(key, value);
  }
  const slot = (key: StorageKey): SyncSlot => ({ key, read: () => (store.has(key) ? store.get(key)! : null), write: (text: string) => write(key, text) });
  const subscribe = <T>(set: Set<T>, h: T): Unsubscribe => { set.add(h); return () => { set.delete(h); }; };
  function newPlace(fileName: string): string { const handle = "place-" + (++placeCount); places.set(handle, fileName); return handle; }

  const app: AppFacts = { version: "0.0.0", target: "web", online: () => online, onOnlineChange: (h) => subscribe(onlineHandlers, h) };
  const prefs: SyncStore<PrefKey> = {
    get: (key: PrefKey) => (store.has(key) ? store.get(key)! : null),
    set: (key: PrefKey, value: string) => write(key, value),
    remove: (key: PrefKey) => { store.delete(key); },
    onChangedElsewhere: (h) => subscribe(prefHandlers, h),
  };
  const files: MapFiles = {
    open() {
      record("file-picker", "");
      const pick = nextPick; nextPick = null;
      if (!pick) return Promise.resolve(null);
      return Promise.resolve({ name: pick.name, text: pick.text, handle: newPlace(pick.name) });
    },
    save(req) {
      if (refused.has("download")) return Promise.resolve({ status: "unavailable", reason: "blocked" });
      const isMap = req.mime === "application/json";
      let handle: string | undefined;
      if (isMap && req.handle !== undefined && places.has(req.handle) && !req.saveAs) handle = req.handle; // reuse the place: no prompt
      else {
        record("save-prompt", req.suggestedName); // the person is asked for a place
        if (isMap) handle = newPlace(req.suggestedName);
      }
      record("download", req.suggestedName);
      const out: SaveOutcome = handle === undefined ? { status: "saved" } : { status: "saved", place: "/memory/" + places.get(handle)!, handle };
      return Promise.resolve(out);
    },
    watchArrivals(w) {
      watcher = w; // a second watcher replaces the first; a held file stays held for takeHeld()
      return () => { if (watcher === w) watcher = null; };
    },
    takeHeld: () => held.shift() ?? null,
  };
  const handoff: WatchedSlot = { ...slot(HANDOFF_KEY), onChangedElsewhere: (h) => subscribe(handoffHandlers, h) };
  const birdseye: BirdseyeBridge = {
    handoff,
    canOpenViewer: () => true,
    openWindow(address, windowName) {
      if (refused.has("open-window")) return false;
      record("open-window", windowName + " " + address);
      windowOpened = true;
      return true;
    },
  };
  const clipboard: ClipboardWriter = {
    writeText(text) {
      if (refused.has("clipboard-write")) return Promise.reject(new Error("The clipboard refused the write."));
      record("clipboard-write", text);
      return Promise.resolve();
    },
  };
  const share: ShareAddress = { base: () => ({ url: "https://projects.prisantlabs.com/ttrpg-five-foot-step/", publicSite: true }) };
  const startupLink: StartupLinks = {
    initial: () => startLink,
    clear: () => { startLink = ""; }, // the address only: the pending link survives
    pending: () => pendingLink,
    take: () => { const raw = pendingLink; pendingLink = null; startLink = ""; return raw; },
    onArrive(h) {
      linkHandler = h; // one handler; a second replaces the first
      if (pendingLink !== null && !pendingFromLaunch) {
        queueMicrotask(() => {
          if (linkHandler !== h || pendingLink === null || pendingFromLaunch) return; // replaced, or taken, in between
          const raw = pendingLink; pendingLink = null; h(raw);
        });
      }
      return () => { if (linkHandler === h) linkHandler = null; };
    },
  };
  const links: OutsideLinks = {
    openExternal(url) {
      if (refused.has("external-link")) return false;
      record("external-link", url);
      return true;
    },
  };
  const pointerLock: PointerLockFlag = { supported: false };
  const fullScreen: FullScreen = {
    enter(elementId) {
      if (refused.has("full-screen")) return Promise.resolve(false);
      record("full-screen", elementId); setFullScreen(true);
      return Promise.resolve(true);
    },
    leave: () => setFullScreen(false),
    onChange: (h) => subscribe(fullHandlers, h),
  };
  const keptMaps: KeptMaps = {
    list: async () => [...kept.values()].map(({ doc, ...info }) => info).sort(newestFirst),
    get: async (id) => (kept.has(id) ? { ...kept.get(id)! } : null),
    put: async (draft, expectRev) => {
      if (full) throw quotaError(); // inside an async function: the promise rejects
      const { write: record, result } = keptPut(kept.get(draft.id) ?? null, draft, expectRev, copyId);
      if (record) kept.set(record.id, record);
      return result;
    },
    remove: async (id, expectRev) => (expectRev === undefined || kept.get(id)?.rev === expectRev) && kept.delete(id),
  };
  const platform: Platform = { app, prefs, autosave: slot(AUTOSAVE_KEY), autosaveMark: slot(AUTOSAVE_MARK_KEY), keptMaps, files, birdseye, clipboard, share, startupLink, links, pointerLock, fullScreen };

  function heardElsewhere(key: StorageKey | null) {
    if (key === HANDOFF_KEY || key === null) for (const h of [...handoffHandlers]) h();
    if (key !== HANDOFF_KEY && key !== AUTOSAVE_KEY && key !== AUTOSAVE_MARK_KEY) for (const h of [...prefHandlers]) h(key as PrefKey | null);
  }

  return {
    name,
    platform,
    calls,
    remembersPlaces: true,
    fillsUp: true,
    accounts: false,
    setStorageFull(on) { full = on; },
    setRefused(kind, on) { if (on) refused.add(kind); else refused.delete(kind); },
    setNextPick(file) { nextPick = file; },
    setOnline(on) { online = on; for (const h of [...onlineHandlers]) h(on); },
    // The window openWindow opened reads the hand-over slot from the same store: the key is the slot's, written by this window's handoff.write.
    async readHandoffInOpenedWindow() { return windowOpened && store.has(HANDOFF_KEY) ? store.get(HANDOFF_KEY)! : null; },
    setInitialLink(raw) { startLink = raw; pendingLink = raw === "" ? null : raw; pendingFromLaunch = true; },
    async writeElsewhere(key, value) {
      if (value === null) store.delete(key); else store.set(key, value);
      heardElsewhere(key);
    },
    async endFullScreen() { setFullScreen(false); },
    async clearElsewhere() { store.clear(); heardElsewhere(null); },
    async arriveFile(file) {
      const f: OpenedFile = { name: file.name, text: file.text };
      if (watcher) watcher.arrive(f); else held.push(f);
    },
    async arriveLink(raw) {
      if (linkHandler) linkHandler(raw);
      else { pendingLink = raw; pendingFromLaunch = false; }
    },
    reset() {
      store.clear(); kept.clear(); calls.length = 0; refused.clear(); full = false; nextPick = null; watcher = null; held = []; startLink = ""; pendingLink = null; pendingFromLaunch = false;
      linkHandler = null; places.clear(); placeCount = 0; handoffHandlers.clear(); prefHandlers.clear(); onlineHandlers.clear(); online = true; windowOpened = false; fullOn = false; fullHandlers.clear();
    },
  };
}
