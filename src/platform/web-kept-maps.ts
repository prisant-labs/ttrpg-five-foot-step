// The web adapter's kept maps: IndexedDB, because localStorage holds about 5 million characters and one large map takes 742,000 of them.
// If the accounts plan (proposed, docs/plans/2026-12-18-accounts.md) is approved, its stage R2.1 (local library) would take this store over.
//
// Rules this file keeps (src/platform/types.ts, KeptMaps):
// - The database is opened inside a call, never at import. Where storage is blocked or missing, reading window.indexedDB or opening it fails, and that
//   must reject one call, not break the page.
// - Nothing is swallowed. A method resolves only when its transaction has completed, and rejects with the browser's own error (a full disk gives
//   QuotaExceededError).
// Two object stores: "info" holds what the list shows and "docs" holds the map texts, so listing a hundred maps does not read a hundred maps.
import { copyId, keptPut, newestFirst } from "./kept-rule";
import type { KeptMap, KeptMapInfo, KeptMaps, KeptPutResult, TownBattleMaps } from "./types";

const NAME = "gridwalk-kept-maps";

export function createWebKeptMaps(name = NAME): KeptMaps & TownBattleMaps {
  let opening: Promise<IDBDatabase> | null = null;
  function open(): Promise<IDBDatabase> {
    if (opening) return opening;
    const mine = new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open(name, 1); // a missing or blocked indexedDB throws here, which rejects
      request.onupgradeneeded = () => { request.result.createObjectStore("info", { keyPath: "id" }); request.result.createObjectStore("docs"); };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result, forget = () => { if (opening === mine) opening = null; };
        db.onversionchange = () => { db.close(); forget(); }; // a newer version of the app in another tab wants to upgrade
        db.onclose = forget;
        resolve(db);
      };
    });
    opening = mine;
    mine.catch(() => { if (opening === mine) opening = null; }); // the next call tries again
    return mine;
  }
  type Ask = <R>(request: IDBRequest<R>, then: (result: R) => void) => void;
  /** Run work in one transaction. Resolves with what work gave to done, once the transaction has completed. */
  async function run<T>(mode: IDBTransactionMode, work: (info: IDBObjectStore, docs: IDBObjectStore, ask: Ask, done: (value: T) => void) => void): Promise<T> {
    // strict: "completed" means written to disk, because the editor gives up its other copy of a map on the strength of it.
    const begin = (db: IDBDatabase) => db.transaction(["info", "docs"], mode, mode === "readwrite" ? { durability: "strict" } : undefined);
    let tx: IDBTransaction;
    try { tx = begin(await open()); } catch (e) {
      if ((e as { name?: unknown })?.name !== "InvalidStateError") throw e;
      opening = null; // the browser closed the connection under us: open it once more
      tx = begin(await open());
    }
    return new Promise<T>((resolve, reject) => {
      let value: T, failure: unknown = null;
      const stop = (e: unknown) => { failure = failure || e; try { tx.abort(); } catch (x) { reject(failure); } };
      tx.oncomplete = () => resolve(value);
      tx.onabort = () => reject(failure || tx.error || new Error("The browser stopped the write."));
      const ask: Ask = (request, then) => { request.onsuccess = () => { try { then(request.result); } catch (e) { stop(e); } }; };
      try { work(tx.objectStore("info"), tx.objectStore("docs"), ask, (v) => { value = v; }); } catch (e) { stop(e); }
    });
  }
  /** Give then the whole record, or null. */
  const read = (info: IDBObjectStore, docs: IDBObjectStore, ask: Ask, id: string, then: (map: KeptMap | null) => void) =>
    ask(info.get(id) as IDBRequest<KeptMapInfo | undefined>, (i) => {
      if (!i) then(null);
      else ask(docs.get(id) as IDBRequest<string | undefined>, (doc) => then(doc === undefined ? null : { ...i, doc }));
    });
  return {
    list: () => run<KeptMapInfo[]>("readonly", (info, docs, ask, done) => ask(info.getAll() as IDBRequest<KeptMapInfo[]>, (all) => done(all.sort(newestFirst)))),
    get: (id) => run<KeptMap | null>("readonly", (info, docs, ask, done) => read(info, docs, ask, id, done)),
    put: (draft, expectRev) => run<KeptPutResult>("readwrite", (info, docs, ask, done) => read(info, docs, ask, draft.id, (was) => {
      const { write, result } = keptPut(was, draft, expectRev, copyId);
      if (write) { const { doc, ...rest } = write; docs.put(doc, write.id); info.put(rest); }
      done(result);
    })),
    remove: (id, expectRev) => run<boolean>("readwrite", (info, docs, ask, done) => ask(info.get(id) as IDBRequest<KeptMapInfo | undefined>, (was) => {
      const go = !!was && (expectRev === undefined || was.rev === expectRev);
      if (go) { info.delete(id); docs.delete(id); }
      done(go);
    })),
    renew: (id, at) => run<boolean>("readwrite", (info, docs, ask, done) => ask(info.get(id) as IDBRequest<KeptMapInfo | undefined>, (was) => {
      if (was?.untouched) info.put({ ...was, changedAt: Math.max(was.changedAt, at) });
      done(!!was?.untouched);
    })),
  };
}

export const webKeptMaps: KeptMaps = createWebKeptMaps();
