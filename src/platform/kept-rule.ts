// The one rule for saving a kept map (platform.keptMaps) or a kept town (townPlatform.towns), shared by every adapter: the web's IndexedDB stores, the
// desktop stub and the tests' in-memory stores. A save names the revision it started from. When that revision is gone, because another window saved the map or removed it, the save becomes a copy
// with its own id. It never writes over the other version.
import type { KeptMap, KeptPutResult } from "./types";

/** What a save does. write is the record to store, or null when the store already holds this text. */
export function keptPut<Kept extends Pick<KeptMap, "id" | "rev" | "doc" | "untouched">>(was: Kept | null, draft: Omit<Kept, "rev">, expectRev: number | null, copyId: () => string): { write: Kept | null; result: KeptPutResult } {
  const same = !!was && was.doc === draft.doc;
  // The same text again (a retry after a lost answer, or a second window with the same autosave) writes nothing, so "last changed" stays true.
  if (was && same && (draft.untouched || !was.untouched)) return { write: null, result: { id: was.id, rev: was.rev, copied: false } };
  if (was ? same || was.rev === expectRev : expectRev === null) {
    const rev = was ? was.rev + 1 : 1;
    return { write: { ...draft, rev } as Kept, result: { id: draft.id, rev, copied: false } };
  }
  const id = copyId();
  return { write: { ...draft, id, rev: 1 } as unknown as Kept, result: { id, rev: 1, copied: true } };
}

/** A new id for a copy. It only has to differ from every other id in this store. */
export const copyId = (): string => "copy_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

/** Newest first, the order every adapter lists kept maps in. */
export const newestFirst = (a: { changedAt: number }, b: { changedAt: number }): number => b.changedAt - a.changedAt;
