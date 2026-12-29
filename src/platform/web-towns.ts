// The web adapter's part for the town editor: the store of kept towns, the texts a closing page leaves behind, and picking or dropping pictures.
// It is reached through src/platform/town.ts and never through index.ts, because whatever index.ts imports is in the battle map editor's build.
//
// The store keeps the rules of web-kept-maps.ts: the database is opened inside a call and never at import, a method resolves only when its transaction
// has completed, and nothing is swallowed. Opening it and running a transaction are written out here a second time. To share that code, it would have to
// move out of web-kept-maps.ts, and the battle map editor's files would change for a page that is not part of the app yet.
// Three object stores: "info" holds what the list shows, "docs" the town texts, and "pictures" the trace pictures, by [town, picture key].
import { copyId, keptPut, newestFirst } from "./kept-rule";
import type { KeptPutResult, KeptTown, KeptTownInfo, KeptTowns, LeftoverSlots, OpenedFile, OpenTown, PictureFile, TownFiles, TownPictures, TownPlatform, Unsubscribe } from "./types";

const NAME = "fivefootstep-kept-towns";
const LEFTOVER = "fivefootstep.town.leftover.";
const OPEN_TOWN = "fivefootstep.town.open";
const OPEN_LOCK = OPEN_TOWN + ".";
const LEFT_OPEN = OPEN_TOWN + ".left.";
const A_DAY = 86_400_000;

const lastSeen = (t: KeptTownInfo) => t.openedAt ?? t.changedAt;
/** The towns that are one too many (KeptTowns.prune): untouched, not among the `most` of those that were made or opened last, and not to be spared. */
export const tooMany = (all: KeptTownInfo[], most: number, spare: string[]): string[] => all.filter((t) => t.untouched).sort((a, b) => lastSeen(b) - lastSeen(a)).slice(most).map((t) => t.id).filter((id) => !spare.includes(id));

type Ask = <R>(request: IDBRequest<R>, then: (result: R) => void) => void;
interface Stores { info: IDBObjectStore; docs: IDBObjectStore; pictures: IDBObjectStore; ask: Ask }

export function createWebKeptTowns(name = NAME): KeptTowns {
  let opening: Promise<IDBDatabase> | null = null;
  function open(): Promise<IDBDatabase> {
    if (opening) return opening;
    const mine = new Promise<IDBDatabase>((resolve, reject) => {
      const request = window.indexedDB.open(name, 1); // a missing or blocked indexedDB throws here, which rejects
      request.onupgradeneeded = () => { const db = request.result; db.createObjectStore("info", { keyPath: "id" }); db.createObjectStore("docs"); db.createObjectStore("pictures"); };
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
  /** Run work in one transaction. Resolves with what work gave to done, once the transaction has completed. */
  async function run<T>(mode: IDBTransactionMode, work: (stores: Stores, done: (value: T) => void) => void): Promise<T> {
    // strict: "completed" means written to disk, because the page then forgets the text it would have left behind.
    const begin = (db: IDBDatabase) => db.transaction(["info", "docs", "pictures"], mode, mode === "readwrite" ? { durability: "strict" } : undefined);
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
      try { work({ info: tx.objectStore("info"), docs: tx.objectStore("docs"), pictures: tx.objectStore("pictures"), ask }, (v) => { value = v; }); } catch (e) { stop(e); }
    });
  }
  /** Give then the whole record, or null. */
  const read = ({ info, docs, ask }: Stores, id: string, then: (town: KeptTown | null) => void) =>
    ask(info.get(id) as IDBRequest<KeptTownInfo | undefined>, (i) => {
      if (!i) then(null);
      else ask(docs.get(id) as IDBRequest<string | undefined>, (doc) => then(doc === undefined ? null : { ...i, doc }));
    });
  /** Every picture of one town: an array sorts after any text, so [id, []] is past the last key. */
  const picturesOf = (id: string) => IDBKeyRange.bound([id], [id, []]);
  const erase = ({ info, docs, pictures }: Stores, id: string) => { info.delete(id); docs.delete(id); pictures.delete(picturesOf(id)); };
  return {
    list: () => run<KeptTownInfo[]>("readonly", ({ info, ask }, done) => ask(info.getAll() as IDBRequest<KeptTownInfo[]>, (all) => done(all.sort(newestFirst)))),
    get: (id) => run<{ town: KeptTown; pictures: TownPictures } | null>("readonly", (s, done) => read(s, id, (town) => {
      if (!town) return done(null);
      const pictures: TownPictures = {};
      done({ town, pictures });
      for (const key of town.pictures) s.ask(s.pictures.get([id, key]) as IDBRequest<string | undefined>, (src) => { if (src !== undefined) pictures[key] = src; });
    })),
    put: (draft, expectRev, given) => run<KeptPutResult>("readwrite", (s, done) => read(s, draft.id, (was) => {
      const { write, result } = keptPut<KeptTown>(was, draft, expectRev, copyId);
      done(result);
      if (!write) return;
      const { doc, ...rest } = write;
      s.docs.put(doc, write.id); s.info.put(rest);
      s.ask(s.pictures.getAllKeys(picturesOf(write.id)), (keys) => {
        const there = new Set(keys.map((k) => (k as string[])[1])), wanted = new Set(write.pictures);
        for (const key of there) if (!wanted.has(key)) s.pictures.delete([write.id, key]);
        for (const key of wanted) if (!there.has(key) && given[key] !== undefined) s.pictures.put(given[key], [write.id, key]);
      });
    })),
    opened: (id, at) => run<void>("readwrite", (s) => s.ask(s.info.get(id) as IDBRequest<KeptTownInfo | undefined>, (i) => { if (i?.untouched) s.info.put({ ...i, openedAt: at }); })),
    remove: (id) => run<boolean>("readwrite", (s, done) => s.ask(s.info.getKey(id), (key) => {
      if (key !== undefined) erase(s, id);
      done(key !== undefined);
    })),
    prune: (most, spare) => run<string[]>("readwrite", (s, done) => s.ask(s.info.getAll() as IDBRequest<KeptTownInfo[]>, (all) => {
      const ids = tooMany(all, most, spare);
      for (const id of ids) erase(s, id);
      done(ids);
    })),
  };
}

export const webLeftovers: LeftoverSlots = {
  list() {
    const store = window.localStorage, keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => !!k && k.startsWith(LEFTOVER));
    return keys.flatMap((k) => { const text = store.getItem(k); return text === null ? [] : [{ key: k.slice(LEFTOVER.length), text }]; });
  },
  write(key, text) { window.localStorage.setItem(LEFTOVER + key, text); },
  remove(key) { window.localStorage.removeItem(LEFTOVER + key); },
};

/** What a page writes down when it goes, beside the lock below: a page that is loaded again has no lock until its script runs, and its town must still be
 *  there then. Nobody can know whether a page that goes will come back, so this counts for a day. It costs one more kept town for each tab that was closed.
 *  Each tab has a note of its own, because two tabs may have the same town open. The tab remembers the name of its note over a reload. */
const left = {
  write(id: string) {
    left.forget(); const key = LEFT_OPEN + crypto.getRandomValues(new Uint32Array(1))[0].toString(36) + "." + id;
    window.localStorage.setItem(key, String(Date.now())); window.sessionStorage.setItem(LEFT_OPEN, key);
  },
  forget() { const key = window.sessionStorage.getItem(LEFT_OPEN); if (key !== null) { window.localStorage.removeItem(key); window.sessionStorage.removeItem(LEFT_OPEN); } },
  /** The towns of the last day. What is older is thrown away. */
  list(): string[] {
    const store = window.localStorage, keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => !!k && k.startsWith(LEFT_OPEN));
    return keys.flatMap((k) => { if (Math.abs(Date.now() - Number(store.getItem(k))) < A_DAY) return [k.slice(k.indexOf(".", LEFT_OPEN.length) + 1)]; store.removeItem(k); return []; });
  },
};

/** The lock that says which town this tab has open. The browser lets go of it by itself when the tab closes, also after a crash. */
let held: { id: string; letGo(): void } | null = null;
function hold(id: string) {
  if (held?.id === id) return;
  held?.letGo();
  let over = false, free = () => {};
  held = { id, letGo() { over = true; free(); } };
  // shared, because two tabs may have the same town open. The lock is held until the promise is settled.
  navigator.locks?.request(OPEN_LOCK + id, { mode: "shared" }, () => new Promise<void>((done) => {
    free = done; if (over) done();
    try { left.forget(); } catch (e) { /* no storage, and so no note */ }
  })).catch(() => { /* a page that may not use locks: everywhere() says so */ });
}
export const webOpenTown: OpenTown = {
  read: () => window.sessionStorage.getItem(OPEN_TOWN),
  write(text) { hold(text); window.sessionStorage.setItem(OPEN_TOWN, text); },
  leaving: left.write,
  async everywhere() {
    try {
      // the notes are read before and after the locks, because a page may swap one for the other at this very moment
      const before = left.list(), { held: now = [], pending = [] } = await navigator.locks.query();
      return [...before, ...left.list(), ...[...now, ...pending].flatMap(({ name }) => name?.startsWith(OPEN_LOCK) ? [name.slice(OPEN_LOCK.length)] : [])];
    } catch (e) { return null; }
  },
};

const asPicture = (file: File): Promise<PictureFile> => file.arrayBuffer().then((b): PictureFile => ({ name: file.name, mime: file.type, bytes: new Uint8Array(b) }), (): PictureFile => ({ name: file.name, failed: true }));
/** A town file, read as the battle map editor reads a map (web-files.ts): FileReader honours a UTF-16 byte order mark. */
const asText = (file: File) => new Promise<OpenedFile>((resolve) => {
  const reader = new FileReader();
  reader.onload = () => resolve({ name: file.name, text: String(reader.result) });
  reader.onerror = () => resolve({ name: file.name, failed: true });
  reader.readAsText(file);
});

/** The input of the last picking. Some browsers throw away an input that nothing holds, and the answer would never come. */
let picking: HTMLInputElement | null = null;

export const webTownPictures: Pick<TownFiles, "pickPictures" | "watchDrops"> = {
  pickPictures: () => new Promise((resolve) => {
    // A new input for each picking, never put on the page: web-files.ts takes the first hidden file input that the page has for its own.
    const input = picking = document.createElement("input");
    input.type = "file"; input.accept = "image/png,image/jpeg,image/webp,image/gif"; input.multiple = true;
    input.addEventListener("change", () => { void Promise.all([...(input.files ?? [])].map(asPicture)).then(resolve); });
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  }),
  watchDrops(arrive): Unsubscribe {
    // Text that is dragged into a box to type in belongs to that box, as in web-files.ts.
    const forField = (e: DragEvent) => !!e.dataTransfer && ![...e.dataTransfer.types].includes("Files") && !!(e.target as Element | null)?.closest?.("input, textarea");
    const over = (e: DragEvent) => { if (!forField(e)) e.preventDefault(); }; // a browser only allows a drop when dragover and drop are both cancelled
    const drop = (e: DragEvent) => {
      if (forField(e)) return;
      e.preventDefault();
      const files = [...(e.dataTransfer?.files ?? [])], pictures = files.filter((f) => f.type.startsWith("image/"));
      if (files.length) void Promise.all([Promise.all(pictures.map(asPicture)), Promise.all(files.filter((f) => !pictures.includes(f)).map(asText))]).then(([p, o]) => arrive(p, o));
    };
    window.addEventListener("dragover", over); window.addEventListener("drop", drop);
    return () => { window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); };
  },
};

/** The page is about to close, to be hidden, or to be put to sleep. A phone may give only the second. */
export function onLeaving(handler: () => void): Unsubscribe {
  const hidden = () => { if (document.visibilityState === "hidden") handler(); };
  window.addEventListener("pagehide", handler); window.addEventListener("beforeunload", handler); document.addEventListener("visibilitychange", hidden);
  return () => { window.removeEventListener("pagehide", handler); window.removeEventListener("beforeunload", handler); document.removeEventListener("visibilitychange", hidden); };
}
