// The platform interface (stage R1.7, L0). The editor and the Bird's-eye page reach the browser, or later the desktop shell, only through
// one object of type Platform. A web adapter implements it with today's code, moved (L1 to L3). A desktop adapter implements it in Run 3
// (the desktop app, not approved yet), and must fit without changing the editor again. tests/platform-contract.ts is the suite every adapter
// must pass; docs/ARCHITECTURE.md ("The platform layer") explains the rules below and the decision about src/birdseye/.
//
// Rules this file keeps:
// - No browser type appears here: no File, Blob, Window, Event or element. Data crosses as text, bytes (Uint8Array) and plain objects.
//   An element the web adapter needs (the drop zone) is named by its id.
// - Preferences, the autosave slot and the Bird's-eye hand-over slot are synchronous, and a failed write THROWS inside the call. The adapter
//   never swallows the error: the editor relies on the throw to show its notice inside the click that caused the write (rule 5 of section 2.2
//   of the modernization plan). Where the editor carries on after a failure (autosave, with a notice; preferences, without one), it keeps its own try/catch.
// - Opening the Bird's-eye window, writing to the clipboard, starting the file picker and starting a download begin inside the call, before it
//   returns, with no await first. Safari refuses a pop-up or a clipboard write that starts after an await (rule 6).
// - Everything that waits on the person or on the disk returns a promise: opening and saving files, the map library, sign-in.

/** Stops a subscription. Calling it twice does nothing. */
export type Unsubscribe = () => void;

/* ---------------------------------------------------------------- storage: preferences, the autosave slot, the hand-over slot */

/** Every storage key the editor and the Bird's-eye page use starts with "gridwalk." (kept from the working name: renaming would orphan saved data). */
export type StorageKey = `gridwalk.${string}`;

/**
 * The browser preferences, one key each. The first fifteen are the editor's (ui.ts, StoreKey); the editor stores JSON text under them.
 * gridwalk.prebuilts holds the prebuilts the DM saved, as src/core/personal.ts writes them (src/editor/my-prebuilts.ts): work, not a preference, so a failed write is never swallowed.
 * gridwalk.style, gridwalk.reduceMotion and gridwalk.readings are also read by the Bird's-eye page. gridwalk.b3d.<name> are the Bird's-eye page's own
 * switches ("1" or "0"). Adding a preference is a new name here and a line in tests/platform-contract.test.ts (the frozen key list).
 */
export type PrefKey =
  | "gridwalk.reduceMotion" | "gridwalk.ambienceVolume" | "gridwalk.fpDetail" | "gridwalk.fpMouse" | "gridwalk.levels3d" | "gridwalk.fpSmooth"
  | "gridwalk.ambience" | "gridwalk.style" | "gridwalk.panel" | "gridwalk.collapsed" | "gridwalk.libOpen" | "gridwalk.newMapStarter" | "gridwalk.readings" | "gridwalk.namedCreatures" | "gridwalk.tvScale"
  | "gridwalk.prebuilts"
  | `gridwalk.b3d.${string}`;

/**
 * A synchronous key-value store of text. Web: localStorage, the same keys. Desktop: the web view's localStorage, the same keys.
 * Every method may throw: get when storage is blocked, set when storage is full or blocked. When storage is full, set throws an error
 * whose name is "QuotaExceededError" and the stored value stays as it was. Nothing here catches; the caller decides what a failure means.
 */
export interface SyncStore<K extends StorageKey = StorageKey> {
  /** The text stored under key, or null when there is none. */
  get(key: K): string | null;
  /** Store text under key. Throws (name "QuotaExceededError") when it does not fit. */
  set(key: K, value: string): void;
  remove(key: K): void;
  /**
   * Called after another window of the app wrote or removed one of these keys, with the key, or with null when the whole store was cleared
   * (web: the "storage" event of another tab or frame on the same site, whose key is null for localStorage.clear()). Never called for this
   * window's own writes. Only preferences reach it: a change of the autosave slot or the hand-over slot does not. The Bird's-eye page needs
   * it for Style and Reduce motion, which it applies the moment the editor changes them (src/birdseye/ink.ts and standees.ts).
   */
  onChangedElsewhere(handler: (key: K | null) => void): Unsubscribe;
}

/** One fixed key of a SyncStore, for a value that has a single home: the autosave slot and the Bird's-eye hand-over. Same throw rules. */
export interface SyncSlot {
  readonly key: StorageKey;
  read(): string | null;
  /** Throws (name "QuotaExceededError") when the text does not fit; the slot then keeps its previous text. */
  write(text: string): void;
}

/** A slot that another window of the app can also write (web: the "storage" event of another tab or frame on the same site). */
export interface WatchedSlot extends SyncSlot {
  /** Called after another window wrote or removed the slot. Never called for this window's own writes. */
  onChangedElsewhere(handler: () => void): Unsubscribe;
}

/* ---------------------------------------------------------------- kept maps: the maps the DM had open before this one */

/** What the list of kept maps shows about one map. */
export interface KeptMapInfo {
  id: string;
  name: string;
  settingId: string;
  /** Rises with every save of this map. */
  rev: number;
  /** When the map was last changed, in milliseconds since 1970. For an untouched map: when it arrived. */
  changedAt: number;
  /** True for a generated, linked or pasted map nobody has edited yet. Only these are ever removed without the DM asking. */
  untouched: boolean;
  /** Checksums, as the editor makes them: of the text in this record and, only when the autosave slot did not take that text, of the older text of this map
      still in the slot, with the id of that writing. They say which record an autosave belongs to, and whether it is older. */
  texts?: string[];
}
/** A kept map with its text: the JSON the editor saves. The store never looks inside it. */
export interface KeptMap extends KeptMapInfo { doc: string }
export type KeptMapDraft = Omit<KeptMap, "rev">;
/** Where a save went. copied: the revision it started from was gone, so it became a new map with this id and nothing was overwritten. */
export interface KeptPutResult { id: string; rev: number; copied: boolean }

/**
 * The maps this browser keeps besides the open one. Web: IndexedDB. Desktop stub: memory. Every method returns a promise, and rejects when the store is
 * missing, blocked or full (name "QuotaExceededError"); an adapter swallows nothing. A resolved put is on disk.
 * This is not the "library" member below: that one belongs to the accounts plan, which is not approved.
 */
export interface KeptMaps {
  /** Every kept map without its text, newest first. */
  list(): Promise<KeptMapInfo[]>;
  get(id: string): Promise<KeptMap | null>;
  /** expectRev is the revision the caller started from, or null for a map that was never kept (src/platform/kept-rule.ts). */
  put(draft: KeptMapDraft, expectRev: number | null): Promise<KeptPutResult>;
  /** Delete a map for good. With expectRev, only while it is still at that revision. Resolves true when it deleted something. */
  remove(id: string, expectRev?: number): Promise<boolean>;
}

/** What the town editor may do with the kept battle maps: look, add, and put one that nobody has edited back at the top. It cannot delete one. */
export interface TownBattleMaps extends Pick<KeptMaps, "get" | "put"> {
  /** Somebody asked for this map again: it counts as made at `at`, so it is not the next one to go. Only for a map that is still untouched, and nothing
   *  else about it changes, its revision included. Looking and writing is one step. Resolves false when the map is gone or somebody has edited it. */
  renew(id: string, at: number): Promise<boolean>;
}

/* ---------------------------------------------------------------- files: Open, Save, PNG export, drag and drop */

/**
 * A file that was opened, picked or dropped: its name, and its text read as UTF-8, or failed when it could not be read.
 * handle: where the file lives, as the adapter names it. It is opaque: the editor keeps it beside the open map and gives it back to save().
 * The web gives none (a download is always a new file). The desktop gives one for a file it can write back to.
 */
export type OpenedFile = { name: string; text: string; handle?: string } | { name: string; failed: true };

/** What to save. A map is JSON text; a picture is PNG bytes. */
export interface SaveRequest {
  /** The file name to offer, e.g. "old-keep.battlemap.json". */
  suggestedName: string;
  mime: "application/json" | "image/png";
  data: string | Uint8Array;
  /**
   * The handle of the map being saved, from OpenedFile.handle or from the last "saved" outcome for this map. With no handle the adapter asks
   * the person for a place (the web: starts a download, which counts as asking). With a handle it writes to the same place without asking.
   * Only a map save carries one: a PNG save is never given a map handle, and an adapter that is given one still asks and returns none.
   */
  handle?: string;
  /** Desktop: ask for a place even when this map already has one (Save As). The web always offers a download, so it ignores this. */
  saveAs?: boolean;
}

/**
 * How a save ended. "unavailable" carries the reason, because the editor words its copy-the-JSON dialog differently for each:
 *   no-route     the hosted viewer offers no download route ("File downloads are not available in this view.")
 *   host-failed  the hosted viewer's download failed ("The download did not go through.")
 *   blocked      the browser refused the download ("This browser blocked the download.")
 * place is where the desktop wrote the file, to show it; the web leaves it out.
 * handle names that place for the next save of the same map (see SaveRequest.handle). A map save on an adapter that can remember a place
 * returns it; a PNG save never does. The editor drops the handle when a new map, a link or a sample replaces the open map (L2's work).
 * Each save resolves with its own outcome: two saves in flight never share one.
 */
export type SaveOutcome =
  | { status: "saved"; place?: string; handle?: string }
  | { status: "cancelled" }
  | { status: "unavailable"; reason: "no-route" | "host-failed" | "blocked" };

/** Files that arrive without a picker: dropped on the drop zone, or (desktop) opened with the app ("Open with") or dropped on its window. */
export interface FileArrivals {
  /** The id of the element a drop must land on. An id the page does not have ("window") means the whole window, as the desktop adapter always takes it. */
  dropZone: string;
  /** True while the page takes no file, as when a dialog of the editor is open. The pointer then shows it, and neither the page nor the browser opens the file. */
  closed?(): boolean;
  /** Called synchronously, once for each change: true when a file is over the zone and would be taken, false when it is not or no longer. For the highlight. */
  hover?(over: boolean): void;
  /** One call per arrival. others: the rest of the .json files, when several files were dropped at once. */
  arrive(file: OpenedFile, others?: OpenedFile[]): void;
}

export interface MapFiles {
  /**
   * Ask the person for a map file. The picker starts before open() returns (browsers refuse a picker that starts after an await).
   * Resolves with the file, or null when the person cancels (web: the file input's cancel event). Never rejects.
   */
  open(): Promise<OpenedFile | null>;
  /**
   * Save a map or a picture. On the web, when no hosted-viewer route applies, the download starts before save() returns.
   * The hosted-viewer route (window.claude) stays inside the web adapter, dormant, as today (rule 4). Resolves; never rejects.
   */
  save(request: SaveRequest): Promise<SaveOutcome>;
  /**
   * Watch for files that arrive without a picker. One watcher at a time; a second replaces the first (and the first's unsubscribe then does
   * nothing). A file that arrives while no watcher exists (desktop: "Open with" before the page has loaded) is held, never given to
   * arrive(): take it with takeHeld().
   */
  watchArrivals(watcher: FileArrivals): Unsubscribe;
  /**
   * The next held file, once, or null when none is held (files come back in the order they arrived). Synchronous on purpose: start() takes
   * it right after it decodes the start-up link and opens it like a link, so the map start() chooses can never be replaced afterwards by a
   * file that arrives from a callback. Delivering a held file to the first watcher instead would hand it over after start() had already
   * chosen a map, and two watchers registered back to back could lose it.
   */
  takeHeld(): OpenedFile | null;
}

/* ---------------------------------------------------------------- the town editor: its own store, files and links (src/platform/town.ts) */

/** What the list of kept towns shows about one town. */
export interface KeptTownInfo extends Omit<KeptMapInfo, "settingId"> {
  /** The keys of the trace pictures that the town's text names. The pictures themselves are stored apart from the text. */
  pictures: string[];
  /** When a town that nobody edited was last opened again. Missing when it was not. */
  openedAt?: number;
}
/** A kept town with its text, in which each trace picture is a key and not the picture. The store never looks inside the text. */
export interface KeptTown extends KeptTownInfo { doc: string }
export type KeptTownDraft = Omit<KeptTown, "rev">;
/** Trace pictures as data addresses, by their keys. */
export type TownPictures = Record<string, string>;

/**
 * The towns this browser keeps, in a store of their own beside the battle maps'. The rules are those of KeptMaps: the same promise when a method
 * resolves, the same errors, the same copy when another window got there first (src/platform/kept-rule.ts).
 */
export interface KeptTowns {
  /** Every kept town without its text, newest first. */
  list(): Promise<KeptTownInfo[]>;
  /** A town with those of its pictures that are there. A missing picture is left out, so a town always opens. */
  get(id: string): Promise<{ town: KeptTown; pictures: TownPictures } | null>;
  /** One write for the text and its pictures: both are kept, or neither. A picture that is already there is not written again, and one the town no longer names is removed. */
  put(draft: KeptTownDraft, expectRev: number | null, pictures: TownPictures): Promise<KeptPutResult>;
  /** Somebody opened this town again. Only written down for a town that nobody edited (untouched), and nothing else about it changes. */
  opened(id: string, at: number): Promise<void>;
  /** Delete a town and its pictures for good. Resolves true when it deleted something. */
  remove(id: string): Promise<boolean>;
  /** Of the towns that nobody has edited (untouched), keep the `most` that were made or opened last and delete the others, but never one whose id is in `spare`.
   *  Looking and deleting is one step, so a town that another window edits at the same moment is never deleted. Resolves with the ids of the deleted towns. */
  prune(most: number, spare: string[]): Promise<string[]>;
}

/** Which town each tab has open. */
export interface OpenTown extends Pick<SyncSlot, "read" | "write"> {
  /** The page of this town is about to close, or to be loaded again. Until it has the town again, or for a day, the town counts as open. Can throw. */
  leaving(id: string): void;
  /** The ids of the towns that are open now, in every tab of this browser, and of those that a page left a moment ago (leaving). Resolves with null when
   *  the browser cannot tell. Never rejects. */
  everywhere(): Promise<string[] | null>;
}

/**
 * Texts that a closing page leaves behind, one for each page. The store above answers later, and a page that closes cannot wait for it. Synchronous.
 * Every method can throw where storage is blocked, and write also throws when the text does not fit.
 */
export interface LeftoverSlots {
  list(): { key: string; text: string }[];
  write(key: string, text: string): void;
  remove(key: string): void;
}

/** A picture that was picked or dropped: its name, its type as the browser gives it, and its bytes, or failed when it could not be read. */
export type PictureFile = { name: string; mime: string; bytes: Uint8Array } | { name: string; failed: true };

export interface TownFiles extends Pick<MapFiles, "open" | "save"> {
  /** Ask the person for pictures. The picker starts before the call returns. Resolves with an empty list when the person cancels. Never rejects. */
  pickPictures(): Promise<PictureFile[]>;
  /** Files dropped anywhere on the page, all of one drop together: pictures as bytes and everything else as text. */
  watchDrops(arrive: (pictures: PictureFile[], others: OpenedFile[]) => void): Unsubscribe;
}

/** What the town editor asks of the browser. Its own door (src/platform/town.ts), so the battle map editor's build does not carry it. */
export interface TownPlatform {
  readonly towns: KeptTowns;
  readonly leftovers: LeftoverSlots;
  /** Which town this tab has open, for a reload. Each tab has its own, and it is gone when the tab closes. The other tabs can see it as well (everywhere). */
  readonly openTown: OpenTown;
  readonly files: TownFiles;
  /** Open the battle map editor in a new tab. Returns false when the browser refused the tab. */
  openBattleMapEditor(): boolean;
  /** The maps that the battle map editor keeps besides the open one (Platform.keptMaps, the same store). The town editor may look one up and add one, and no more. */
  readonly battleMaps: TownBattleMaps;
  /** Call handler when this page may be about to close or be hidden, the last moment a text can be left behind. */
  onLeaving(handler: () => void): Unsubscribe;
}

/* ---------------------------------------------------------------- the Bird's-eye window */

export interface BirdseyeBridge {
  /** The hand-over slot (gridwalk.handoff3d): the editor writes the map here and the Bird's-eye page reads it. Synchronous; a full disk throws. */
  readonly handoff: WatchedSlot;
  /** False where the viewer cannot run beside the editor (web: a page opened as a file: address). */
  canOpenViewer(): boolean;
  /**
   * Open the viewer in its own window or tab, or reuse the one with this name, at an address relative to the editor's
   * (e.g. "prototypes/spike3d/?from=editor"). It starts before it returns, with no await first. Returns false when it was refused
   * (a pop-up blocker). Desktop: a second app window.
   */
  openWindow(address: string, name: string): boolean;
}

/* ---------------------------------------------------------------- clipboard, share address, links, pointer lock, app facts */

export interface ClipboardWriter {
  /**
   * Put text on the system clipboard. The write starts before writeText returns, with no await first. Never throws: when the clipboard
   * is missing or refused, the promise rejects, and the editor falls back to selecting the text for Ctrl+C.
   */
  writeText(text: string): Promise<void>;
}

/** Where a share link should point. Web: this page's own address when it is served over http(s) outside the hosted viewer, else the public
    site (publicSite true). Desktop: always the public site. */
export interface ShareAddress {
  base(): { url: string; publicSite: boolean };
}

/**
 * The start-up link: a generated-map link (#v=2&s=...) or a map link (#map=1....), and later links of optional parts such as #share=<token>
 * (the accounts plan, proposed). The text is routed by routeStartupLink (src/platform/startup-link.ts), the one parser for both adapters.
 * Web: location.hash and hashchange. Desktop: a deep link or a command-line argument.
 */
export interface StartupLinks {
  /** The link the app was opened with, as written ("#v=2&s=..."), or "" when there is none (and "" once it is cleared or taken). */
  initial(): string;
  /** Take the link off the address, so a reload does not open it again. Never throws. It does not drop the pending link (see pending()). */
  clear(): void;
  /**
   * The link nobody has taken yet, or null: the link the app was opened with, or the newest link that arrived while no handler was
   * registered. A part of the app that loads later (a share-link part of the accounts plan, proposed) finds an unclaimed link here.
   * An unclaimed link survives until take(), also after clear().
   */
  pending(): string | null;
  /**
   * Give the pending link, once, and drop it: the next call gives null. It also takes the link off the address, as clear() does.
   * A part that handles a link takes it. When no optional part exists (the web today), the editor takes it at start, shows
   * "Could not open that link" and clears the address.
   */
  take(): string | null;
  /**
   * Links that arrive while the app runs (web: a link pasted into an open tab). One call per link, with its raw text. One handler at a
   * time; a second replaces the first, as watchArrivals does. A link that arrives while no handler is registered is held (it becomes
   * pending) and given once to the first handler registered, in a microtask after onArrive returns; a take() before then takes it instead.
   * The link the app was opened with is not delivered here: read it with initial() or take() it.
   */
  onArrive(handler: (raw: string) => void): Unsubscribe;
}

/** Links to pages outside the app (the README, the licence). Web: a new tab. Desktop: the system browser. */
export interface OutsideLinks {
  /** Starts before it returns. Returns false when it was refused. */
  openExternal(url: string): boolean;
}

/** Walk's mouse lock. The calls themselves stay on the canvas in the raycaster (the same API on both); this flag says whether they work here. */
export interface PointerLockFlag {
  readonly supported: boolean;
}

/**
 * Full screen for TV mode: one part of the page alone on the whole screen. The part is named by its element id.
 * A refusal is ordinary (the browser's settings, a page inside a frame, a desktop with no host yet): the part then fills the window.
 */
export interface FullScreen {
  /**
   * Ask for full screen. The request starts before enter() returns, with no await first: browsers refuse one that does not come from a click
   * or a key. Resolves true when the part has the whole screen, and false when it was refused. Never throws and never rejects.
   */
  enter(elementId: string): Promise<boolean>;
  /** Leave full screen. Does nothing when the page is not in it. Never throws. */
  leave(): void;
  /** Called with true when full screen starts and with false when it ends, also when the person ends it (web: the browser takes the Escape key for that). */
  onChange(handler: (on: boolean) => void): Unsubscribe;
}

export interface AppFacts {
  /** The app's version, as package.json gives it (e.g. "0.6.0"). */
  readonly version: string;
  /** Which adapter this build carries; src/platform/index.ts chooses it at build time (L4). */
  readonly target: "web" | "desktop";
  online(): boolean;
  onOnlineChange(handler: (online: boolean) => void): Unsubscribe;
}

/* ---------------------------------------------------------------- the accounts plan (proposed): types only, no implementation */

/** One map in the local library, as the accounts plan (proposed) describes it in its section 2.3. Nothing builds it in Run 1. */
export interface LibraryRecord {
  id: string;
  name: string;
  /** The map's canonical JSON text, as canonical() writes it. */
  doc: string;
  schemaVersion: number;
  /** Rises with every local save. */
  localRev: number;
  /** The server revision this copy last matched, or null. */
  baseRev: number | null;
  dirty: boolean;
  ownerId: string | null;
  deletedAt: string | null;
  thumb: Uint8Array | null;
}

/** The result of a library save: a save whose starting revision is gone becomes a copy, never an overwrite. */
export type LibraryPutResult = { status: "saved"; localRev: number } | { status: "copied"; id: string; localRev: number };

/** The local map library of the accounts plan (proposed). Web: IndexedDB. Desktop: files in the app-data folder. */
export interface LibraryStore {
  list(): Promise<Omit<LibraryRecord, "doc">[]>;
  get(id: string): Promise<LibraryRecord | null>;
  /** expectRev is the localRev the editor started from (null for a new record). */
  put(record: LibraryRecord, expectRev: number | null): Promise<LibraryPutResult>;
  /** Marks the record deleted (deletedAt); it does not erase it. */
  remove(id: string): Promise<void>;
}

/** What the sign-in return carries: an exchange code, or the provider's error. */
export type SignInCallback = { code: string } | { error: string };

/** Sign-in of the accounts plan (proposed). Email code needs neither method: it is typed into the app. */
export interface SignIn {
  /** Web: a full-page redirect to the provider (the promise settles only if the redirect could not start). Desktop: the system browser. */
  start(provider: "google" | "discord", returnTo: string): Promise<void>;
  /** The return from the provider (web: ?code= on the page's address; desktop: a deep link). A return that came before a handler is held for the first one. */
  onCallback(handler: (result: SignInCallback) => void): Unsubscribe;
}

/* ---------------------------------------------------------------- the whole interface, one member per row of the capability table */

export interface Platform {
  /** App facts: version, target name, online state. */
  readonly app: AppFacts;
  /** Preferences: gridwalk.<name>, synchronous. */
  readonly prefs: SyncStore<PrefKey>;
  /** The autosave slot: gridwalk.autosave.v1, synchronous. */
  readonly autosave: SyncSlot;
  /** Beside the slot: which kept map the slot's text belongs to, and during a save also whose text comes next (gridwalk.autosave.kept.v1). Synchronous, with the slot's throw rules. */
  readonly autosaveMark: SyncSlot;
  /** The maps kept besides the open one. */
  readonly keptMaps: KeptMaps;
  /** Open a map file, save a map file, export a PNG, drag and drop. */
  readonly files: MapFiles;
  /** Open Bird's-eye: the hand-over slot and the separate window. */
  readonly birdseye: BirdseyeBridge;
  readonly clipboard: ClipboardWriter;
  /** Public address for share links. */
  readonly share: ShareAddress;
  /** Start-up link. */
  readonly startupLink: StartupLinks;
  /** Open an outside link. */
  readonly links: OutsideLinks;
  /** Pointer lock in Walk. */
  readonly pointerLock: PointerLockFlag;
  /** Full screen in TV mode. */
  readonly fullScreen: FullScreen;
  /** Map library: the accounts plan (proposed). Absent in every Run 1 adapter. */
  readonly library?: LibraryStore;
  /** Sign-in: the accounts plan (proposed). Absent in every Run 1 adapter. */
  readonly signIn?: SignIn;
}
