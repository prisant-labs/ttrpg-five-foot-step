// An in-memory adapter of the platform interface, wrapped in a contract rig (tests/platform-contract.ts). It is the reference the contract is
// written against at L0, before any real adapter exists: it keeps every rule of src/platform/types.ts, so a check that fails here is a wrong
// check, not a wrong adapter. tests/platform-contract.test.ts also breaks copies of it on purpose, to show that each timing and throw rule has a
// check that fails. It runs in Node (Vitest) and in a browser page (e2e/editor-platform-contract.cjs). Nothing in src/ imports it.
import type { ContractRig, HostCall, HostCallKind } from "../platform-contract";
import type { FileArrivals, OpenedFile, Platform, PrefKey, StorageKey, Unsubscribe } from "../../src/platform/types";

/** The error a full localStorage throws: a DOMException named QuotaExceededError where DOMException exists (browsers, Node 17 and later). */
function quotaError(): Error {
  const message = "The quota has been exceeded.";
  if (typeof DOMException === "function") return new DOMException(message, "QuotaExceededError") as unknown as Error;
  return Object.assign(new Error(message), { name: "QuotaExceededError" });
}

export function memoryRig(name = "memory"): ContractRig {
  const store = new Map<string, string>();
  const calls: HostCall[] = [];
  const refused = new Set<HostCallKind>();
  let full = false;
  let nextPick: { name: string; text: string } | null = null;
  let watcher: FileArrivals | null = null;
  let held: OpenedFile[] = [];
  let startLink = "";
  const linkHandlers = new Set<(raw: string) => void>();
  const handoffHandlers = new Set<() => void>();
  const onlineHandlers = new Set<(online: boolean) => void>();

  const record = (kind: HostCallKind, detail: string) => { calls.push({ kind, detail }); };
  function write(key: StorageKey, value: string) {
    if (full) throw quotaError(); // never swallowed: the caller decides what a full disk means
    store.set(key, value);
  }
  const slot = (key: StorageKey) => ({ key, read: () => (store.has(key) ? store.get(key)! : null), write: (text: string) => write(key, text) });
  const subscribe = <T>(set: Set<T>, h: T): Unsubscribe => { set.add(h); return () => { set.delete(h); }; };

  const platform: Platform = {
    app: { version: "0.0.0", target: "web", online: () => true, onOnlineChange: (h) => subscribe(onlineHandlers, h) },
    prefs: {
      get: (key: PrefKey) => (store.has(key) ? store.get(key)! : null),
      set: (key: PrefKey, value: string) => write(key, value),
      remove: (key: PrefKey) => { store.delete(key); },
    },
    autosave: slot("gridwalk.autosave.v1"),
    files: {
      open() {
        record("file-picker", "");
        const pick = nextPick; nextPick = null;
        return Promise.resolve(pick ? { name: pick.name, text: pick.text } : null);
      },
      save(req) {
        if (refused.has("download")) return Promise.resolve({ status: "unavailable", reason: "blocked" });
        record("download", req.suggestedName);
        return Promise.resolve({ status: "saved" });
      },
      watchArrivals(w) {
        watcher = w;
        const early = held; held = [];
        if (early.length) queueMicrotask(() => { for (const f of early) if (watcher === w) w.arrive(f); });
        return () => { if (watcher === w) watcher = null; };
      },
    },
    birdseye: {
      handoff: { ...slot("gridwalk.handoff3d"), onChangedElsewhere: (h) => subscribe(handoffHandlers, h) },
      canOpenViewer: () => true,
      openWindow(address, windowName) {
        if (refused.has("open-window")) return false;
        record("open-window", windowName + " " + address);
        return true;
      },
    },
    clipboard: {
      writeText(text) {
        if (refused.has("clipboard-write")) return Promise.reject(new Error("The clipboard refused the write."));
        record("clipboard-write", text);
        return Promise.resolve();
      },
    },
    share: { base: () => ({ url: "https://projects.prisantlabs.com/ttrpg-five-foot-step/", publicSite: true }) },
    startupLink: {
      initial: () => startLink,
      clear: () => { startLink = ""; },
      onArrive: (h) => subscribe(linkHandlers, h),
    },
    links: {
      openExternal(url) {
        if (refused.has("external-link")) return false;
        record("external-link", url);
        return true;
      },
    },
    pointerLock: { supported: false },
  };

  return {
    name,
    platform,
    calls,
    setStorageFull(on) { full = on; },
    setRefused(kind, on) { if (on) refused.add(kind); else refused.delete(kind); },
    setNextPick(file) { nextPick = file; },
    async writeElsewhere(key, value) {
      if (value === null) store.delete(key); else store.set(key, value);
      if (key === "gridwalk.handoff3d") for (const h of [...handoffHandlers]) h();
    },
    async arriveFile(file) {
      const f: OpenedFile = { name: file.name, text: file.text };
      if (watcher) watcher.arrive(f); else held.push(f);
    },
    async arriveLink(raw) { for (const h of [...linkHandlers]) h(raw); },
    reset() {
      store.clear(); calls.length = 0; refused.clear(); full = false; nextPick = null; watcher = null; held = []; startLink = "";
      linkHandlers.clear(); handoffHandlers.clear(); onlineHandlers.clear();
    },
  };
}
