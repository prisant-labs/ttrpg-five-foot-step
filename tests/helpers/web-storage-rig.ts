// The web adapter's storage part (src/platform/web-storage.ts) wrapped in a contract rig (tests/platform-contract.ts), for L1 of stage R1.7.
// It runs only the storage checks (prefs.*, autosave.*, handoff.*): files, the Bird's-eye window, the clipboard and links are not in the web
// adapter until L2 and L3, so the other members of its platform are the in-memory reference's and no check reaches them (runContract's only
// argument keeps the rest out). Two hosts give the adapter its window:
//   nodeHost()  a stand-in window with a stand-in localStorage that can be made full, for Vitest.
//   pageHost()  the page's real window and localStorage, with Storage.prototype.setItem wrapped so it can throw QuotaExceededError, for the
//               browser run (e2e/editor-platform-contract.cjs), where the real thing is what has to pass in Chromium, Firefox and WebKit.
import type { ContractRig } from "../platform-contract";
import type { Platform } from "../../src/platform/types";
import { webStorage } from "../../src/platform/web-storage";
import { memoryRig } from "./memory-platform";

/** The ids of the checks the web storage rig runs. */
export const STORAGE_CHECKS = (id: string): boolean => /^(prefs|autosave|handoff)\./.test(id);

export interface WebStorageHost {
  /** The area a storage event of this window's localStorage names. */
  readonly area: unknown;
  setFull(on: boolean): void;
  /** Write (or, with null, remove) a key the way another window would: the full-disk switch does not apply. */
  put(key: string, value: string | null): void;
  clear(): void;
  /** Dispatch a "storage" event to this window with the given key and area. */
  fire(key: string | null, area: unknown): void;
}

const quota = (): Error => new DOMException("The quota has been exceeded.", "QuotaExceededError") as unknown as Error;

/** A stand-in localStorage and window for Node. It is installed as globalThis.window; the adapter reaches window.localStorage inside each call. */
export function nodeHost(): WebStorageHost & { win: Record<string, unknown>; install(): void; uninstall(): void } {
  const map = new Map<string, string>();
  let full = false;
  const listeners = new Set<(ev: unknown) => void>();
  const area = {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => { if (full) throw quota(); map.set(k, String(v)); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
  const win: Record<string, unknown> = {
    localStorage: area,
    addEventListener: (type: string, fn: (ev: unknown) => void) => { if (type === "storage") listeners.add(fn); },
    removeEventListener: (type: string, fn: (ev: unknown) => void) => { if (type === "storage") listeners.delete(fn); },
  };
  return {
    area, win,
    install() { (globalThis as { window?: unknown }).window = win; },
    uninstall() { delete (globalThis as { window?: unknown }).window; },
    setFull(on) { full = on; },
    put(key, value) { if (value === null) map.delete(key); else map.set(key, value); },
    clear() { map.clear(); },
    fire(key, a) { for (const fn of [...listeners]) fn({ key, storageArea: a }); },
  };
}

/** The page's own window and localStorage. Storage.prototype.setItem is wrapped once so a full disk can be switched on. */
export function pageHost(): WebStorageHost {
  let full = false;
  const proto = Storage.prototype as Storage & { __ffsWrapped?: boolean };
  if (!proto.__ffsWrapped) {
    const set = proto.setItem;
    proto.setItem = function (this: Storage, k: string, v: string) {
      if ((window as unknown as { __ffsFull?: boolean }).__ffsFull && this === window.localStorage) throw quota();
      return set.call(this, k, v);
    };
    proto.__ffsWrapped = true;
  }
  return {
    area: window.localStorage,
    setFull(on) { full = on; (window as unknown as { __ffsFull?: boolean }).__ffsFull = full; },
    put(key, value) { if (value === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value); },
    clear() { window.localStorage.clear(); },
    fire(key, a) { window.dispatchEvent(new StorageEvent("storage", { key, storageArea: a as Storage })); },
  };
}

export function webStorageRig(name: string, host: WebStorageHost): ContractRig {
  const base = memoryRig(name);
  const platform: Platform = { ...base.platform, prefs: webStorage.prefs, autosave: webStorage.autosave, birdseye: { ...base.platform.birdseye, handoff: webStorage.birdseye.handoff } };
  return {
    ...base,
    name,
    platform,
    remembersPlaces: false,
    setStorageFull: (on) => host.setFull(on),
    async writeElsewhere(key, value) { host.put(key, value); host.fire(key, host.area); },
    async clearElsewhere() { host.clear(); host.fire(null, host.area); },
    reset() { host.setFull(false); host.clear(); base.reset(); },
  };
}
