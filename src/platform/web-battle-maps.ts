// What the town editor may do with the battle maps that the battle map editor keeps (TownBattleMaps in types.ts): the editor's own store, and a way to give a
// map that nobody has edited a new date. It is a file of its own so that the battle map editor's build does not carry it.
import { NAME, createWebKeptMaps } from "./web-kept-maps";
import type { KeptMapInfo, TownBattleMaps } from "./types";

export function createWebBattleMaps(name = NAME): TownBattleMaps {
  const { get, put } = createWebKeptMaps(name);
  /** One transaction on a connection of its own, which is closed again. Resolves when the date is on disk, and rejects with the browser's own error. */
  const renew = (id: string, at: number) => new Promise<boolean>((resolve, reject) => {
    const request = window.indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.transaction!.abort(); // the store is gone, and only the editor's own adapter makes one
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result, tx = db.transaction("info", "readwrite", { durability: "strict" }), info = tx.objectStore("info");
      let found = false;
      tx.oncomplete = () => { db.close(); resolve(found); };
      tx.onabort = () => { db.close(); reject(tx.error); };
      (info.get(id) as IDBRequest<KeptMapInfo | undefined>).onsuccess = (e) => {
        const was = (e.target as IDBRequest<KeptMapInfo | undefined>).result;
        if (was?.untouched) { found = true; info.put({ ...was, changedAt: Math.max(was.changedAt, at) }); }
      };
    };
  });
  return { get, put, renew };
}
