// The hosts of the web adapter's storage part (src/platform/web-storage.ts), for stage R1.7. tests/helpers/web-rig.ts wraps them, with the files
// part's hosts (web-files-rig.ts), in one contract rig. The storage checks are prefs.*, autosave.* and handoff.*. Two hosts give the adapter its window:
//   nodeHost()  a stand-in window with a stand-in localStorage that can be made full, for Vitest.
//   pageHost()  the page's real window and localStorage, with Storage.prototype.setItem wrapped so it can throw QuotaExceededError, for the
//               browser run (e2e/editor-platform-contract.cjs), where the real thing is what has to pass in Chromium, Firefox and WebKit.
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
export function nodeHost(): WebStorageHost & { win: Record<string, unknown>; install(): void; uninstall(): void; dispatch(type: string, ev?: Record<string, unknown>): void } {
  const map = new Map<string, string>();
  let full = false;
  const listeners = new Map<string, Set<(ev: unknown) => void>>();
  const area = {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => { if (full) throw quota(); map.set(k, String(v)); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
  const win: Record<string, unknown> = {
    localStorage: area,
    addEventListener: (type: string, fn: (ev: unknown) => void) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type)!.add(fn); },
    removeEventListener: (type: string, fn: (ev: unknown) => void) => { listeners.get(type)?.delete(fn); },
  };
  const dispatch = (type: string, ev: Record<string, unknown> = {}) => { for (const fn of [...(listeners.get(type) ?? [])]) fn({ type, ...ev }); };
  return {
    area, win, dispatch,
    install() { (globalThis as { window?: unknown }).window = win; },
    uninstall() { delete (globalThis as { window?: unknown }).window; },
    setFull(on) { full = on; },
    put(key, value) { if (value === null) map.delete(key); else map.set(key, value); },
    clear() { map.clear(); },
    fire(key, a) { dispatch("storage", { key, storageArea: a }); },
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
    const put = IDBObjectStore.prototype.put; // the same switch for the kept maps' database
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      if ((window as unknown as { __ffsFull?: boolean }).__ffsFull) throw quota();
      return key === undefined ? put.call(this, value) : put.call(this, value, key);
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
