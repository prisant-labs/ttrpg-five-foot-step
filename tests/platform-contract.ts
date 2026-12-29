// The platform contract (stage R1.7): the checks every adapter of src/platform/types.ts must pass. Run 3 (the desktop app, not approved yet)
// is done when the desktop adapter passes the checks the web adapter passes.
//
// The checks are plain functions with no test framework, so the same list runs in two places:
//   - Vitest, tests/platform-contract.test.ts: one it() per check, against each rig that file lists.
//   - Chromium, Firefox and WebKit, e2e/editor-platform-contract.cjs: the script bundles tests/helpers/platform-contract-page.ts, which imports
//     this file, and runs it inside a page served over http.
// A rig wraps one adapter with the controls a check needs: a record of the calls the adapter makes to its host (made at the moment of the
// call, so a check can tell a call that started before the method returned from one that started after an await), a switch that makes the
// backing storage full, refusals (a pop-up blocker, a denied clipboard, a blocked download), the next file the picker returns, and pushes
// from outside (another window writing storage, a dropped file, a link arriving). docs/TESTING.md ("The platform contract") says what runs when.
import type {
  FileArrivals, KeptMap, KeptMapDraft, KeptMapInfo, KeptPutResult, LibraryPutResult, LibraryRecord, OpenedFile, Platform, PrefKey, SaveOutcome, SaveRequest, SignInCallback, StorageKey,
} from "../src/platform/types";

// The shape of the interface, checked by tsc (npm run typecheck). Each row of the capability table is the member named here, and the type
// is spelled out in full, not written as the interface's own name: a row that names the declaration it checks holds by definition and pins
// nothing. A change to a member's type fails the typecheck until this table changes with it, in the same pull request.
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Holds<T extends true> = T;
type Stop = () => void;
type InterfaceShape = [
  Holds<Same<keyof Platform, "app" | "prefs" | "autosave" | "autosaveMark" | "keptMaps" | "files" | "birdseye" | "clipboard" | "share" | "startupLink" | "links" | "pointerLock" | "fullScreen" | "library" | "signIn">>,
  Holds<Same<Platform["app"], { readonly version: string; readonly target: "web" | "desktop"; online(): boolean; onOnlineChange(handler: (online: boolean) => void): Stop }>>,
  Holds<Same<Platform["prefs"], {
    get(key: PrefKey): string | null; set(key: PrefKey, value: string): void; remove(key: PrefKey): void;
    onChangedElsewhere(handler: (key: PrefKey | null) => void): Stop;
  }>>,
  Holds<Same<Platform["autosave"], { readonly key: StorageKey; read(): string | null; write(text: string): void }>>,
  Holds<Same<Platform["autosaveMark"], { readonly key: StorageKey; read(): string | null; write(text: string): void }>>,
  Holds<Same<Platform["keptMaps"], {
    list(): Promise<KeptMapInfo[]>; get(id: string): Promise<KeptMap | null>;
    put(draft: KeptMapDraft, expectRev: number | null): Promise<KeptPutResult>; remove(id: string, expectRev?: number): Promise<boolean>;
  }>>,
  Holds<Same<KeptMap, { id: string; name: string; settingId: string; rev: number; changedAt: number; untouched: boolean; texts?: string[]; doc: string }>>,
  Holds<Same<KeptPutResult, { id: string; rev: number; copied: boolean }>>,
  Holds<Same<Platform["files"], {
    open(): Promise<OpenedFile | null>; save(request: SaveRequest): Promise<SaveOutcome>;
    watchArrivals(watcher: FileArrivals): Stop; takeHeld(): OpenedFile | null;
  }>>,
  Holds<Same<OpenedFile, { name: string; text: string; handle?: string } | { name: string; failed: true }>>,
  Holds<Same<SaveRequest, { suggestedName: string; mime: "application/json" | "image/png"; data: string | Uint8Array; handle?: string; saveAs?: boolean }>>,
  Holds<Same<SaveOutcome, { status: "saved"; place?: string; handle?: string } | { status: "cancelled" } | { status: "unavailable"; reason: "no-route" | "host-failed" | "blocked" }>>,
  Holds<Same<FileArrivals, { dropZone: string; closed?(): boolean; hover?(over: boolean): void; arrive(file: OpenedFile, others?: OpenedFile[]): void }>>,
  Holds<Same<Platform["birdseye"], {
    readonly handoff: { readonly key: StorageKey; read(): string | null; write(text: string): void; onChangedElsewhere(handler: () => void): Stop };
    canOpenViewer(): boolean; openWindow(address: string, name: string): boolean;
  }>>,
  Holds<Same<Platform["clipboard"], { writeText(text: string): Promise<void> }>>,
  Holds<Same<Platform["share"], { base(): { url: string; publicSite: boolean } }>>,
  Holds<Same<Platform["startupLink"], {
    initial(): string; clear(): void; pending(): string | null; take(): string | null; onArrive(handler: (raw: string) => void): Stop;
  }>>,
  Holds<Same<Platform["links"], { openExternal(url: string): boolean }>>,
  Holds<Same<Platform["pointerLock"], { readonly supported: boolean }>>,
  Holds<Same<Platform["fullScreen"], { enter(elementId: string): Promise<boolean>; leave(): void; onChange(handler: (on: boolean) => void): Stop }>>,
  Holds<Same<Platform["library"], {
    list(): Promise<Omit<LibraryRecord, "doc">[]>; get(id: string): Promise<LibraryRecord | null>;
    put(record: LibraryRecord, expectRev: number | null): Promise<LibraryPutResult>; remove(id: string): Promise<void>;
  } | undefined>>,
  Holds<Same<Platform["signIn"], {
    start(provider: "google" | "discord", returnTo: string): Promise<void>; onCallback(handler: (result: SignInCallback) => void): Stop;
  } | undefined>>,
  Holds<Same<SignInCallback, { code: string } | { error: string }>>,
];

/**
 * The calls an adapter makes to its host, each recorded when it is made. detail: the window name, the text written, the file name, the address.
 * "download" is a file written or a download started. "save-prompt" is the host asking the person where to put it: the desktop's save dialog.
 * Where the host cannot remember a place (the web), every save starts a new file, and that counts as asking: it records both.
 */
export type HostCallKind = "open-window" | "clipboard-write" | "file-picker" | "download" | "external-link" | "save-prompt" | "full-screen";
export interface HostCall { kind: HostCallKind; detail: string }

export interface ContractRig {
  readonly name: string;
  readonly platform: Platform;
  /** True where the host can remember where a map was saved or opened from (desktop): then open() and a map save give a handle. False on the web. */
  readonly remembersPlaces: boolean;
  /** True where the adapter implements the accounts plan's members (proposed): library and signIn. False for every Run 1 adapter. */
  readonly accounts: boolean;
  /** False where the backing storage cannot fill up (the desktop stub keeps values in memory). */
  readonly fillsUp: boolean;
  /** Host calls in the order the adapter made them. */
  readonly calls: HostCall[];
  /** While true, every write to the backing storage fails the way a full disk does (an error named QuotaExceededError). */
  setStorageFull(full: boolean): void;
  /** While true, the host refuses that kind of call: a pop-up blocker, a denied clipboard, a blocked download, a refused outside link, a refused full screen. */
  setRefused(kind: Exclude<HostCallKind, "file-picker" | "save-prompt">, refused: boolean): void;
  /** What the next file picker gives: a file, or null for a cancel. */
  setNextPick(file: { name: string; text: string } | null): void;
  /** Start the app as if it was opened with this link ("" for none): initial() gives it and it is pending. Call before the check reads the link. */
  setInitialLink(raw: string): void;
  /** Another window of the app writes (or, with null, removes) a key. Resolves once this window could have heard of it. */
  writeElsewhere(key: StorageKey, value: string | null): Promise<void>;
  /** Another window clears the whole store (web: localStorage.clear(), whose storage event has no key). Resolves once this window could have heard. */
  clearElsewhere(): Promise<void>;
  /** A file arrives without a picker (a drop on the drop zone; desktop: "Open with"). With no watcher it is held. Resolves once it could have been delivered. */
  arriveFile(file: { name: string; text: string }): Promise<void>;
  /** A start-up link arrives while the app runs. With no handler it is held. Resolves once it could have been delivered. */
  arriveLink(raw: string): Promise<void>;
  /** Flip the online state: online() gives it from now on, and every onOnlineChange handler hears it (web: navigator.onLine and the window's online and offline events). */
  setOnline(online: boolean): void;
  /** The person ends full screen without the app (web: the Escape key). Resolves once the app could have heard. */
  endFullScreen(): Promise<void>;
  /** What the window that openWindow() last opened reads from the hand-over slot, or null when it reads nothing or no window was opened. Resolves once it has read. */
  readHandoffInOpenedWindow(): Promise<string | null>;
  /** Called before every check: storage emptied and not full, no refusals, no calls, no watchers or subscriptions left. */
  reset(): void;
}

export interface ContractCheck {
  /** A stable id, "<row>.<what>". */
  id: string;
  /** The row of the capability table (section 2.2 of the modernization plan) the check belongs to. */
  row: string;
  title: string;
  run(rig: ContractRig): void | Promise<void>;
}

export interface CheckResult { id: string; title: string; ok: boolean; detail: string }

function fail(message: string): never { throw new Error(message); }
function expect(ok: unknown, message: string): void { if (!ok) fail(message); }
const isThenable = (v: unknown): boolean => !!v && (typeof v === "object" || typeof v === "function") && typeof (v as { then?: unknown }).then === "function";
const json = (v: unknown) => { try { return JSON.stringify(v); } catch (e) { return String(v); } };
const callsOf = (rig: ContractRig, kind: HostCallKind) => rig.calls.filter((c) => c.kind === kind);
/** Run fn, which must throw synchronously; give back what it threw. */
function thrownBy(fn: () => unknown, what: string): unknown {
  let returned: unknown;
  try { returned = fn(); } catch (e) { return e; }
  return fail(what + " did not throw" + (isThenable(returned) ? " synchronously (it returned a promise: the throw must happen inside the call)" : ""));
}
const isQuota = (e: unknown) => !!e && typeof e === "object" && (e as { name?: unknown }).name === "QuotaExceededError";
/** A promise that settles within ms, or a failure naming what never settled. */
function within<T>(p: Promise<T>, ms: number, what: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(what + " did not settle within " + ms + " ms")), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}
const sameFile = (got: OpenedFile | null, want: { name: string; text: string }) => !!got && got.name === want.name && "text" in got && got.text === want.text;
/** Wait one task, so a microtask or a zero-length timer the adapter queued has run. Called twice, it also catches a second delivery. */
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
const handleOf = (o: SaveOutcome): string | undefined => (o.status === "saved" ? o.handle : undefined);
const mapRequest = (extra: Partial<SaveRequest> = {}): SaveRequest => ({ suggestedName: "keep.battlemap.json", mime: "application/json", data: "{\"name\":\"Keep\"}", ...extra });
const pngRequest = (extra: Partial<SaveRequest> = {}): SaveRequest => ({ suggestedName: "keep-level-1-50px.png", mime: "image/png", data: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...extra });
const prompts = (rig: ContractRig) => callsOf(rig, "save-prompt").length;

const keptDraft = (extra: Partial<KeptMapDraft> = {}): KeptMapDraft => ({ id: "a", name: "Keep", settingId: "castle", doc: "{\"levels\":[1]}", changedAt: 1000, untouched: false, ...extra });
/** Run fn, whose promise must reject; give back what it rejected with. A throw inside the call is a failure: the caller only watches the promise. */
async function rejectedBy(fn: () => Promise<unknown>, what: string): Promise<unknown> {
  let p: Promise<unknown>;
  try { p = fn(); } catch (e) { return fail(what + " threw inside the call; it must return a promise that rejects"); }
  expect(isThenable(p), what + " must return a promise");
  let gave: unknown;
  try { gave = await within(p, 5000, what); } catch (e) { return e; }
  return fail(what + " resolved with " + json(gave) + "; a failure must reject, never be swallowed");
}

const DROP = { name: "dropped.battlemap.json", text: "{\"name\":\"Dropped\"}" };

export const CHECKS: ContractCheck[] = [
  /* ---------------- preferences, the autosave slot, the hand-over slot: synchronous, and a full disk throws inside the call */
  {
    id: "prefs.roundtrip", row: "Preferences", title: "set, get and remove work synchronously and return plain values, never promises",
    run(rig) {
      const p = rig.platform.prefs;
      const r = p.set("gridwalk.style", "\"parchment\"");
      expect(r === undefined, "set returned " + json(r) + "; it must return nothing (a promise would lose the throw)");
      const got = p.get("gridwalk.style");
      expect(got === "\"parchment\"", "get gave " + json(got));
      expect(p.get("gridwalk.fpDetail") === null, "a key never written must read as null");
      p.remove("gridwalk.style");
      expect(p.get("gridwalk.style") === null, "a removed key must read as null");
    },
  },
  {
    id: "prefs.full-throws", row: "Preferences", title: "on a full disk, set throws QuotaExceededError inside the call and keeps the old value",
    run(rig) {
      const p = rig.platform.prefs;
      p.set("gridwalk.ambience", "\"off\"");
      rig.setStorageFull(true);
      const e = thrownBy(() => p.set("gridwalk.ambience", "\"on\""), "prefs.set on a full disk");
      rig.setStorageFull(false);
      expect(isQuota(e), "prefs.set threw " + json((e as { name?: unknown })?.name) + ", not an error named QuotaExceededError");
      expect(p.get("gridwalk.ambience") === "\"off\"", "the old value must survive the failed write, got " + json(p.get("gridwalk.ambience")));
    },
  },
  {
    id: "autosave.roundtrip", row: "Autosave slot", title: "the autosave slot is gridwalk.autosave.v1 and reads back what it was written, synchronously",
    run(rig) {
      const a = rig.platform.autosave;
      expect(a.key === "gridwalk.autosave.v1", "the autosave key is " + json(a.key) + "; renaming it orphans every saved autosave");
      expect(a.read() === null, "an empty slot must read as null");
      const r = a.write("{\"levels\":[]}");
      expect(r === undefined, "write returned " + json(r) + "; it must return nothing");
      expect(a.read() === "{\"levels\":[]}", "read gave " + json(a.read()));
    },
  },
  {
    id: "autosave.full-throws", row: "Autosave slot", title: "on a full disk, the autosave write throws QuotaExceededError inside the call and keeps the old text",
    run(rig) {
      const a = rig.platform.autosave;
      a.write("old");
      rig.setStorageFull(true);
      const e = thrownBy(() => a.write("new"), "autosave.write on a full disk");
      rig.setStorageFull(false);
      expect(isQuota(e), "autosave.write threw " + json((e as { name?: unknown })?.name) + ", not QuotaExceededError");
      expect(a.read() === "old", "the old autosave must survive the failed write, got " + json(a.read()));
    },
  },
  {
    id: "autosave.mark", row: "Autosave slot", title: "the note beside the autosave slot is gridwalk.autosave.kept.v1, is synchronous, throws on a full disk, and reaches no preference subscriber",
    async run(rig) {
      const m = rig.platform.autosaveMark;
      expect(m.key === "gridwalk.autosave.kept.v1", "the key is " + json(m.key));
      expect(m.read() === null, "an empty note must read as null");
      m.write("one");
      expect(m.read() === "one" && rig.platform.autosave.read() === null, "the note must read back, and leave the slot alone");
      const heard: unknown[] = [], stop = rig.platform.prefs.onChangedElsewhere((k) => { heard.push(k); });
      await rig.writeElsewhere("gridwalk.autosave.kept.v1", "two");
      stop();
      expect(heard.length === 0, "a change of the note reached the preference subscriber (heard " + json(heard) + ")");
      if (!rig.fillsUp) return;
      rig.setStorageFull(true);
      const e = thrownBy(() => m.write("three"), "autosaveMark.write on a full disk");
      rig.setStorageFull(false);
      expect(isQuota(e), "autosaveMark.write threw " + json((e as { name?: unknown })?.name));
    },
  },

  /* ---------------- kept maps: promises, and a save whose starting revision is gone becomes a copy */
  {
    id: "kept.roundtrip", row: "Earlier maps", title: "put, get, list and remove a kept map; the list is newest first and carries no map text",
    async run(rig) {
      const k = rig.platform.keptMaps;
      expect(json(await k.list()) === "[]", "an empty store must list nothing");
      expect(await k.get("a") === null, "an unknown id must give null");
      const one = await k.put(keptDraft(), null), two = await k.put(keptDraft({ id: "b", name: "Newer", changedAt: 2000, untouched: true, doc: "{\"levels\":[2]}" }), null);
      expect(one.id === "a" && one.rev === 1 && !one.copied && two.id === "b", "the first saves gave " + json([one, two]));
      const again = await k.put(keptDraft({ doc: "{\"levels\":[3]}", changedAt: 1500, texts: ["c3", "c1"] }), one.rev);
      expect(again.id === "a" && again.rev === 2 && !again.copied, "a save from the stored revision gave " + json(again));
      const got = await k.get("a");
      expect(!!got && got.doc === "{\"levels\":[3]}" && got.rev === 2 && got.name === "Keep" && got.settingId === "castle" && got.changedAt === 1500 && got.untouched === false, "get gave " + json(got));
      const list = await k.list();
      expect(json(list.map((m) => m.id)) === "[\"b\",\"a\"]", "the list must be newest first, got " + json(list.map((m) => m.id)));
      expect(json(got?.texts) === "[\"c3\",\"c1\"]" && json(list[1].texts) === "[\"c3\",\"c1\"]" && list[0].texts === undefined, "the checksums must come back from get and from the list, got " + json([got, list]));
      expect(list.every((m) => !("doc" in m)) && list[0].untouched === true, "the list must carry no map text, got " + json(list));
      expect(await k.remove("a", 1) === false && !!(await k.get("a")), "a removal that names an old revision must remove nothing");
      expect(await k.remove("a") === true && await k.get("a") === null && await k.remove("a") === false, "remove must delete the map, once");
      expect((await k.list()).length === 1, "removing one map must leave the other");
    },
  },
  {
    id: "kept.gone-revision", row: "Earlier maps", title: "a save whose starting revision is gone becomes a copy and overwrites nothing; the same text again writes nothing",
    async run(rig) {
      const k = rig.platform.keptMaps;
      await k.put(keptDraft(), null); await k.put(keptDraft({ doc: "theirs" }), 1);
      const mine = await k.put(keptDraft({ doc: "mine" }), 1);
      expect(mine.copied && mine.id !== "a" && mine.rev === 1, "a save from revision 1 of a map at revision 2 gave " + json(mine));
      expect((await k.get("a"))?.doc === "theirs", "the other window's version was overwritten: " + json(await k.get("a")));
      expect((await k.get(mine.id))?.doc === "mine", "the copy holds " + json(await k.get(mine.id)));
      const fresh = await k.put(keptDraft({ doc: "new" }), null);
      expect(fresh.copied && fresh.id !== "a", "a first save under an id that is taken gave " + json(fresh));
      const same = await k.put(keptDraft({ doc: "theirs", changedAt: 9000 }), null);
      expect(!same.copied && same.id === "a" && same.rev === 2 && (await k.get("a"))?.changedAt === 1000, "the same text again gave " + json(same) + "; it must write nothing");
      await k.remove("a");
      const back = await k.put(keptDraft({ doc: "after removal" }), 2);
      expect(back.copied && back.id !== "a", "a save of a removed map gave " + json(back));
    },
  },
  {
    id: "kept.full-rejects", row: "Earlier maps", title: "on a full disk, put rejects with QuotaExceededError and keeps the old text",
    async run(rig) {
      const k = rig.platform.keptMaps;
      await k.put(keptDraft(), null);
      rig.setStorageFull(true);
      const e = await rejectedBy(() => k.put(keptDraft({ doc: "bigger" }), 1), "keptMaps.put on a full disk");
      rig.setStorageFull(false);
      expect(isQuota(e), "keptMaps.put rejected with " + json((e as { name?: unknown })?.name) + ", not QuotaExceededError");
      const got = await k.get("a");
      expect(!!got && got.doc === "{\"levels\":[1]}" && got.rev === 1, "the old text must survive the failed save, got " + json(got));
      expect((await k.put(keptDraft({ doc: "bigger" }), 1)).rev === 2, "a save must work again once there is room");
    },
  },
  {
    id: "prefs.changed-elsewhere", row: "Preferences", title: "a preference changed by another window reaches onChangedElsewhere with its key (null for a clear); this window's own writes and the slot keys do not",
    async run(rig) {
      const p = rig.platform.prefs;
      const heard: (string | null)[] = [];
      const stop = p.onChangedElsewhere((k) => { heard.push(k); });
      expect(typeof stop === "function", "onChangedElsewhere must return an unsubscribe function");
      p.set("gridwalk.style", "\"tactical\""); p.remove("gridwalk.style");
      expect(heard.length === 0, "this window's own writes were reported as changes elsewhere (heard " + json(heard) + ")");
      await rig.writeElsewhere("gridwalk.style", "\"parchment\"");
      await rig.writeElsewhere("gridwalk.reduceMotion", "true");
      expect(json(heard) === json(["gridwalk.style", "gridwalk.reduceMotion"]), "after writes elsewhere to gridwalk.style and gridwalk.reduceMotion, heard " + json(heard));
      expect(p.get("gridwalk.style") === "\"parchment\"", "get must see the value the other window wrote, got " + json(p.get("gridwalk.style")));
      await rig.writeElsewhere("gridwalk.style", null);
      expect(json(heard.slice(2)) === json(["gridwalk.style"]) && p.get("gridwalk.style") === null, "a removal elsewhere must report the key (heard " + json(heard.slice(2)) + ")");
      await rig.writeElsewhere("gridwalk.handoff3d", "{}"); await rig.writeElsewhere("gridwalk.autosave.v1", "{}");
      expect(heard.length === 3, "a change of the hand-over or autosave slot reached the preference subscriber (heard " + json(heard.slice(3)) + ")");
      await rig.clearElsewhere();
      expect(heard.length === 4 && heard[3] === null, "a clear elsewhere must give null (heard " + json(heard.slice(3)) + ")");
      stop(); stop();
      await rig.writeElsewhere("gridwalk.style", "\"tactical\"");
      expect(heard.length === 4, "a change after unsubscribe was still heard");
    },
  },
  {
    id: "handoff.full-throws", row: "Open Bird's-eye", title: "the hand-over slot is gridwalk.handoff3d; on a full disk its write throws QuotaExceededError inside the call",
    run(rig) {
      const h = rig.platform.birdseye.handoff;
      expect(h.key === "gridwalk.handoff3d", "the hand-over key is " + json(h.key) + "; the Bird's-eye page reads gridwalk.handoff3d");
      h.write("{\"level\":0}");
      expect(h.read() === "{\"level\":0}", "read gave " + json(h.read()));
      rig.setStorageFull(true);
      const e = thrownBy(() => h.write("{\"level\":1}"), "handoff.write on a full disk");
      rig.setStorageFull(false);
      expect(isQuota(e), "handoff.write threw " + json((e as { name?: unknown })?.name) + ", not QuotaExceededError");
      expect(h.read() === "{\"level\":0}", "the old hand-over must survive the failed write");
    },
  },
  {
    id: "handoff.changed-elsewhere", row: "Open Bird's-eye", title: "a write by another window reaches onChangedElsewhere; this window's own writes do not; unsubscribe stops it",
    async run(rig) {
      const h = rig.platform.birdseye.handoff;
      let heard = 0;
      const stop = h.onChangedElsewhere(() => { heard++; });
      expect(typeof stop === "function", "onChangedElsewhere must return an unsubscribe function");
      h.write("{\"mine\":1}");
      await rig.writeElsewhere("gridwalk.handoff3d", "{\"theirs\":1}");
      expect(heard === 1, "heard " + heard + " changes after one write elsewhere and one own write; want 1");
      stop(); stop();
      await rig.writeElsewhere("gridwalk.handoff3d", "{\"theirs\":2}");
      expect(heard === 1, "a change after unsubscribe was still heard");
    },
  },

  /* ---------------- files: promises, but the picker and the download start inside the call */
  {
    id: "files.open-starts-picker", row: "Open a map file", title: "open() starts the picker before it returns, returns a promise, and resolves with the picked file",
    async run(rig) {
      const want = { name: "keep.battlemap.json", text: "{\"name\":\"Keep\"}" };
      rig.setNextPick(want);
      const p = rig.platform.files.open();
      expect(callsOf(rig, "file-picker").length === 1, "the picker had not started when open() returned (calls: " + json(rig.calls) + "); browsers refuse a picker started after an await");
      expect(isThenable(p), "open() must return a promise");
      const got = await within(p, 2000, "open()");
      expect(sameFile(got, want), "open() gave " + json(got));
    },
  },
  {
    id: "files.open-cancel", row: "Open a map file", title: "open() resolves null when the person cancels the picker",
    async run(rig) {
      rig.setNextPick(null);
      const got = await within(rig.platform.files.open(), 2000, "open() after a cancel");
      expect(got === null, "a cancelled picker gave " + json(got));
    },
  },
  {
    id: "files.save-starts-download", row: "Save a map file", title: "save() of a map starts the download before it returns and resolves saved",
    async run(rig) {
      const p = rig.platform.files.save({ suggestedName: "old-keep.battlemap.json", mime: "application/json", data: "{\"name\":\"Old Keep\"}" });
      const d = callsOf(rig, "download");
      expect(d.length === 1 && d[0].detail === "old-keep.battlemap.json", "the download had not started when save() returned (calls: " + json(rig.calls) + ")");
      expect(isThenable(p), "save() must return a promise");
      const out = await within(p, 2000, "save()");
      expect(out && out.status === "saved", "save() gave " + json(out));
    },
  },
  {
    id: "files.save-png-bytes", row: "Export a PNG", title: "save() takes PNG bytes as a Uint8Array and resolves saved",
    async run(rig) {
      const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
      const out = await within(rig.platform.files.save({ suggestedName: "keep-level-1-50px.png", mime: "image/png", data: bytes }), 2000, "save() of a PNG");
      expect(out && out.status === "saved", "save() of a PNG gave " + json(out));
      expect(callsOf(rig, "download").some((c) => c.detail === "keep-level-1-50px.png"), "no download of keep-level-1-50px.png was made (calls: " + json(rig.calls) + ")");
    },
  },
  {
    id: "files.save-blocked", row: "Save a map file", title: "a blocked download does not throw: save() resolves unavailable, reason blocked, so the editor can show the copy dialog",
    async run(rig) {
      rig.setRefused("download", true);
      let p: Promise<unknown> | undefined;
      try { p = rig.platform.files.save({ suggestedName: "x.battlemap.json", mime: "application/json", data: "{}" }); } catch (e) { fail("save() threw synchronously: " + (e as Error).message); }
      const out = await within(p!, 2000, "save() with downloads blocked");
      expect(json(out) === json({ status: "unavailable", reason: "blocked" }), "a blocked save gave " + json(out));
    },
  },
  {
    id: "files.save-handle", row: "Save a map file", title: "a save with no handle asks for a place; with the handle it reuses it; saveAs asks again; open() gives a handle where the host remembers places",
    async run(rig) {
      const f = rig.platform.files;
      const first = await within(f.save(mapRequest()), 2000, "the first save");
      expect(first.status === "saved", "the first save gave " + json(first));
      expect(prompts(rig) === 1, "a save with no handle must ask for a place, but the host was asked " + prompts(rig) + " times (calls: " + json(rig.calls) + ")");
      const h = handleOf(first);
      if (!rig.remembersPlaces) { expect(h === undefined, "this host cannot remember a place, but save() gave the handle " + json(h)); return; }
      expect(typeof h === "string" && h !== "", "this host remembers places, but a saved map came back with the handle " + json(h));
      const again = await within(f.save(mapRequest({ handle: h })), 2000, "the save with a handle");
      expect(prompts(rig) === 1, "a save with a handle asked for a place again (" + prompts(rig) + " prompts)");
      expect(again.status === "saved" && handleOf(again) === h, "a save with a handle must keep it, gave " + json(again));
      expect(callsOf(rig, "download").length === 2, "the save with a handle wrote nothing (calls: " + json(rig.calls) + ")");
      const as = await within(f.save(mapRequest({ handle: h, saveAs: true })), 2000, "the Save As");
      expect(prompts(rig) === 2 && typeof handleOf(as) === "string", "saveAs must ask for a place again and give a handle (prompts " + prompts(rig) + ", gave " + json(as) + ")");
      await within(f.save(mapRequest()), 2000, "a save with no handle after");
      expect(prompts(rig) === 3, "a save with no handle must ask even after an earlier save asked, prompts " + prompts(rig));
      rig.setNextPick({ name: "opened.battlemap.json", text: "{}" });
      const opened = await within(f.open(), 2000, "open()");
      const oh = opened && "text" in opened ? opened.handle : undefined;
      expect(typeof oh === "string" && oh !== "", "this host remembers places, but open() gave the handle " + json(oh));
      const before = prompts(rig);
      const back = await within(f.save(mapRequest({ handle: oh })), 2000, "the save of an opened file");
      expect(prompts(rig) === before && handleOf(back) === oh, "a save with the handle of an opened file must write back without asking (prompts " + (prompts(rig) - before) + " more, gave " + json(back) + ")");
    },
  },
  {
    id: "files.save-png-no-handle", row: "Export a PNG", title: "a PNG save always asks for a place and never gives a map handle, even when it is passed one",
    async run(rig) {
      const f = rig.platform.files;
      const png = await within(f.save(pngRequest()), 2000, "the PNG save");
      expect(png.status === "saved" && handleOf(png) === undefined, "a PNG save gave " + json(png) + "; it must be saved with no handle");
      const m = await within(f.save(mapRequest()), 2000, "a map save");
      const h = handleOf(m) ?? "place-1"; // a host that remembers nothing is still handed one: the editor must never do this, but it must not reuse it for a picture
      const before = prompts(rig);
      const withHandle = await within(f.save(pngRequest({ handle: h })), 2000, "the PNG save with a map handle");
      expect(prompts(rig) === before + 1, "a PNG save given a map handle must still ask for a place (" + (prompts(rig) - before) + " prompts)");
      expect(withHandle.status === "saved" && handleOf(withHandle) === undefined, "a PNG save given a map handle gave " + json(withHandle) + "; it must return no handle");
    },
  },
  {
    id: "files.save-overlap", row: "Save a map file", title: "two saves in flight each resolve with their own outcome",
    async run(rig) {
      const f = rig.platform.files;
      const a = f.save(mapRequest({ suggestedName: "a.battlemap.json" }));
      rig.setRefused("download", true);
      const b = f.save(mapRequest({ suggestedName: "b.battlemap.json" }));
      rig.setRefused("download", false);
      const [oa, ob] = await within(Promise.all([a, b]), 2000, "two overlapping saves");
      expect(oa.status === "saved", "the first of two overlapping saves gave " + json(oa) + "; it was not refused, so it must resolve saved");
      expect(json(ob) === json({ status: "unavailable", reason: "blocked" }), "the second of two overlapping saves was refused and must resolve unavailable (blocked), gave " + json(ob));
      const c = f.save(mapRequest({ suggestedName: "c.battlemap.json" }));
      const d = f.save(mapRequest({ suggestedName: "d.battlemap.json" }));
      const [oc, od] = await within(Promise.all([c, d]), 2000, "two more overlapping saves");
      expect(oc.status === "saved" && od.status === "saved", "two overlapping saves gave " + json([oc, od]));
      if (rig.remembersPlaces) expect(typeof handleOf(oc) === "string" && handleOf(oc) !== handleOf(od), "two overlapping saves of different maps gave one handle to both (" + json([handleOf(oc), handleOf(od)]) + ")");
    },
  },
  {
    id: "files.arrivals", row: "Open a map file", title: "a file that arrives while a watcher exists is delivered once; a second watcher replaces the first; after unsubscribe a file is held",
    async run(rig) {
      const f = rig.platform.files;
      const a: OpenedFile[] = [], b: OpenedFile[] = [];
      const stopA = f.watchArrivals({ dropZone: "stage", arrive: (x) => a.push(x) });
      await rig.arriveFile(DROP);
      expect(a.length === 1 && sameFile(a[0], DROP), "a dropped file did not arrive (got " + json(a) + ")");
      const stopB = f.watchArrivals({ dropZone: "stage", arrive: (x) => b.push(x) });
      await rig.arriveFile(DROP);
      expect(a.length === 1, "the replaced watcher still received a file");
      expect(b.length === 1 && sameFile(b[0], DROP), "the second watcher did not receive the file (got " + json(b) + ")");
      stopA(); // the replaced watcher's unsubscribe must not remove the new one
      await rig.arriveFile(DROP);
      expect(b.length === 2, "unsubscribing the replaced watcher removed the second watcher (it heard " + json(b.length) + " files, want 2)");
      stopB(); stopB();
      await rig.arriveFile({ name: "late.battlemap.json", text: "{}" });
      expect(a.length === 1 && b.length === 2, "a file arrived after unsubscribe");
      expect(sameFile(f.takeHeld(), { name: "late.battlemap.json", text: "{}" }), "a file that arrived with no watcher must be held for takeHeld()");
    },
  },
  {
    id: "files.held-take", row: "Open a map file", title: "a file held before any watcher is given exactly once, by takeHeld(), and never reaches arrive() after watchArrivals() returned, even when a second watcher replaces the first",
    async run(rig) {
      const f = rig.platform.files;
      const early = { name: "early.battlemap.json", text: "{\"name\":\"Early\"}" };
      expect(f.takeHeld() === null, "takeHeld() with nothing held must give null");
      await rig.arriveFile(early);
      const a: OpenedFile[] = [], b: OpenedFile[] = [];
      f.watchArrivals({ dropZone: "stage", arrive: (x) => a.push(x) });
      f.watchArrivals({ dropZone: "stage", arrive: (x) => b.push(x) }); // replaces the first before any microtask has run
      await tick(); await tick();
      expect(a.length === 0 && b.length === 0, "a held file reached arrive() after watchArrivals() returned (first " + json(a) + ", second " + json(b) + "): start() has chosen its map by then");
      const taken = f.takeHeld();
      expect(!isThenable(taken), "takeHeld() must be synchronous");
      expect(sameFile(taken, early), "takeHeld() gave " + json(taken) + " for the held file; two watchers registered back to back must not lose it");
      expect(f.takeHeld() === null, "takeHeld() gave the held file a second time: " + json(f.takeHeld()));
      await rig.arriveFile({ name: "one.battlemap.json", text: "{}" });
      expect(b.length === 1, "with a watcher registered, a file must go to arrive() and not be held");
      expect(f.takeHeld() === null, "a file that was delivered to a watcher was also held");
    },
  },

  /* ---------------- the Bird's-eye window and the clipboard: they start inside the call, with no await first */
  {
    id: "birdseye.open-window-sync", row: "Open Bird's-eye", title: "openWindow() opens the window before it returns and returns a boolean, not a promise",
    run(rig) {
      const r = rig.platform.birdseye.openWindow("prototypes/spike3d/?from=editor", "fivefootstep3d");
      const o = callsOf(rig, "open-window");
      expect(o.length === 1 && o[0].detail.includes("fivefootstep3d"), "the window had not been opened when openWindow() returned (calls: " + json(rig.calls) + "); Safari refuses a pop-up opened after an await");
      expect(r === true, "openWindow() returned " + (isThenable(r) ? "a promise" : json(r)) + "; want true");
    },
  },
  {
    id: "birdseye.handoff-read", row: "Open Bird's-eye", title: "the window openWindow() opens reads from the hand-over slot what the editor wrote to it",
    async run(rig) {
      const b = rig.platform.birdseye;
      const text = JSON.stringify({ at: 1, level: 0, json: "{\"name\":\"Keep\"}" });
      b.handoff.write(text);
      const r = b.openWindow("prototypes/spike3d/?from=editor", "fivefootstep3d");
      expect(r === true, "openWindow() gave " + json(r) + "; want true");
      const seen = await within(rig.readHandoffInOpenedWindow(), 2000, "the opened window's read of the hand-over slot");
      expect(seen === text, "the window openWindow() opened read " + json(seen) + " from the hand-over slot; the editor wrote " + json(text));
      b.handoff.write(JSON.stringify({ at: 2 }));
      expect((await rig.readHandoffInOpenedWindow()) === JSON.stringify({ at: 2 }), "a second write was not what the opened window read next");
    },
  },
  {
    id: "birdseye.open-window-refused", row: "Open Bird's-eye", title: "a refused window (a pop-up blocker) gives false and does not throw",
    run(rig) {
      rig.setRefused("open-window", true);
      let r: unknown;
      try { r = rig.platform.birdseye.openWindow("prototypes/spike3d/?from=editor", "fivefootstep3d"); } catch (e) { fail("openWindow() threw: " + (e as Error).message); }
      expect(r === false, "a refused window gave " + json(r) + "; want false, so the editor can say the browser blocked it");
      expect(typeof rig.platform.birdseye.canOpenViewer() === "boolean", "canOpenViewer() must give a boolean");
    },
  },
  {
    id: "clipboard.write-sync", row: "Clipboard", title: "writeText() starts the write before it returns and returns a promise that resolves",
    async run(rig) {
      const p = rig.platform.clipboard.writeText("{\"gridwalkClipboard\":1}");
      const w = callsOf(rig, "clipboard-write");
      expect(w.length === 1 && w[0].detail === "{\"gridwalkClipboard\":1}", "the clipboard write had not started when writeText() returned (calls: " + json(rig.calls) + "); Safari refuses a write started after an await");
      expect(isThenable(p), "writeText() must return a promise");
      await within(p, 2000, "writeText()");
    },
  },
  {
    id: "clipboard.refused", row: "Clipboard", title: "a refused clipboard never throws synchronously: the promise rejects, so the editor selects the text instead",
    async run(rig) {
      rig.setRefused("clipboard-write", true);
      let p: Promise<void> | undefined;
      try { p = rig.platform.clipboard.writeText("x"); } catch (e) { fail("writeText() threw synchronously: " + (e as Error).message); }
      expect(isThenable(p), "writeText() must return a promise");
      let rejected = false;
      try { await within(p!, 2000, "writeText() refused"); } catch (e) { rejected = !/did not settle/.test(String((e as Error).message)); }
      expect(rejected, "a refused clipboard write must reject");
    },
  },

  /* ---------------- the share address, the start-up link, outside links, pointer lock, app facts */
  {
    id: "share.base", row: "Public address for share links", title: "base() gives an absolute http(s) address and says whether it is the public site",
    run(rig) {
      const b = rig.platform.share.base();
      expect(b && typeof b.url === "string" && /^https?:\/\/[^#]*$/.test(b.url), "base().url " + json(b && b.url) + " is not an absolute http(s) address without a fragment");
      expect(typeof b.publicSite === "boolean", "base().publicSite must be a boolean");
    },
  },
  {
    id: "startup.initial-clear", row: "Start-up link", title: "initial() gives the link the app was opened with, as written, or \"\"; after clear() it gives \"\"",
    run(rig) {
      const s = rig.platform.startupLink;
      expect(s.initial() === "", "with no link, initial() gave " + json(s.initial()));
      rig.setInitialLink("#v=2&s=dungeon&seed=keep");
      expect(s.initial() === "#v=2&s=dungeon&seed=keep", "initial() gave " + json(s.initial()) + ", not the link as written");
      s.clear();
      expect(s.initial() === "", "after clear(), initial() gave " + json(s.initial()));
      s.clear();
    },
  },
  {
    id: "startup.pending-survives", row: "Start-up link", title: "an unclaimed start-up link survives clear() and reaches a part that takes it later, once; take() also clears the address",
    async run(rig) {
      const s = rig.platform.startupLink;
      expect(s.pending() === null && s.take() === null, "with no link, pending() and take() must give null");
      rig.setInitialLink("#share=abc123");
      expect(s.pending() === "#share=abc123", "pending() gave " + json(s.pending()) + " for the link the app was opened with");
      s.clear(); // what the editor does at start when it does not claim the link
      expect(s.initial() === "", "clear() must take the link off the address");
      expect(s.pending() === "#share=abc123", "an unclaimed link must survive clear() until it is taken, pending() gave " + json(s.pending()));
      const got: string[] = [];
      s.onArrive((raw) => got.push(raw)); // a part that loads later: the launch link is not an arrival
      await tick();
      expect(got.length === 0, "the link the app was opened with was delivered to onArrive (" + json(got) + "); it is read with initial() or take()");
      const taken = s.take();
      expect(taken === "#share=abc123", "a part that loads later got " + json(taken) + " from take()");
      expect(s.take() === null && s.pending() === null, "take() must give the link once, then null (second gave " + json(s.pending()) + ")");
      rig.setInitialLink("#share=again");
      expect(s.initial() === "#share=again", "initial() gave " + json(s.initial()));
      s.take();
      expect(s.initial() === "", "take() must also take the link off the address, initial() gave " + json(s.initial()));
    },
  },
  {
    id: "startup.arrive", row: "Start-up link", title: "a link that arrives while the app runs reaches the handler as written, even with a key this build does not know",
    async run(rig) {
      const got: string[] = [];
      const stop = rig.platform.startupLink.onArrive((raw) => got.push(raw));
      await rig.arriveLink("#share=abc123");
      expect(got.length === 1 && /share=abc123$/.test(got[0]), "the link was not delivered as written (got " + json(got) + ")");
      stop();
      await rig.arriveLink("#v=2&s=dungeon");
      expect(got.length === 1, "a link arrived after unsubscribe");
    },
  },
  {
    id: "startup.arrive-held", row: "Start-up link", title: "a link that arrives with no handler is held and given once to the first handler registered; take() before that takes it instead",
    async run(rig) {
      const s = rig.platform.startupLink;
      await rig.arriveLink("#share=early");
      expect(s.pending() === "#share=early", "a link that arrived with no handler must be pending, pending() gave " + json(s.pending()));
      const got: string[] = [];
      const stop = s.onArrive((raw) => got.push(raw));
      await tick(); await tick();
      expect(got.length === 1 && got[0] === "#share=early", "the held link must reach the first handler exactly once (got " + json(got) + ")");
      expect(s.pending() === null, "a delivered link must no longer be pending, pending() gave " + json(s.pending()));
      stop();
      const again: string[] = [];
      s.onArrive((raw) => again.push(raw));
      await tick(); await tick();
      expect(again.length === 0, "a link that was delivered once was delivered again to the next handler (" + json(again) + ")");
      rig.reset();
      await rig.arriveLink("#share=taken");
      expect(s.take() === "#share=taken", "take() must give a link that arrived with no handler");
      const none: string[] = [];
      s.onArrive((raw) => none.push(raw));
      await tick(); await tick();
      expect(none.length === 0, "a link that take() took was also delivered to a handler (" + json(none) + ")");
    },
  },
  {
    id: "startup.single-handler", row: "Start-up link", title: "a second onArrive handler replaces the first, and the first's unsubscribe does not remove the second",
    async run(rig) {
      const s = rig.platform.startupLink;
      const a: string[] = [], b: string[] = [];
      const stopA = s.onArrive((raw) => a.push(raw));
      const stopB = s.onArrive((raw) => b.push(raw));
      await rig.arriveLink("#share=1");
      expect(a.length === 0 && b.length === 1, "after a second handler registered, a link must go to it alone (first " + json(a) + ", second " + json(b) + ")");
      stopA();
      await rig.arriveLink("#share=2");
      expect(b.length === 2, "the replaced handler's unsubscribe removed the second handler (second heard " + json(b) + ")");
      stopB();
      await rig.arriveLink("#share=3");
      expect(b.length === 2 && s.pending() === "#share=3", "with no handler left, a link must be held, pending() gave " + json(s.pending()));
    },
  },
  {
    id: "links.external-sync", row: "Open an outside link", title: "openExternal() starts before it returns and gives a boolean",
    run(rig) {
      const r = rig.platform.links.openExternal("https://example.org/five-foot-step");
      expect(callsOf(rig, "external-link").length === 1, "the outside link had not been opened when openExternal() returned");
      expect(typeof r === "boolean", "openExternal() gave " + json(r));
    },
  },
  {
    id: "links.external-refused", row: "Open an outside link", title: "a refused outside link gives false and does not throw",
    run(rig) {
      rig.setRefused("external-link", true);
      let r: unknown;
      try { r = rig.platform.links.openExternal("https://example.org/five-foot-step"); } catch (e) { fail("openExternal() threw: " + (e as Error).message); }
      expect(r === false, "a refused outside link gave " + json(r) + "; want false");
      expect(callsOf(rig, "external-link").length === 0, "a refused outside link was recorded as opened");
    },
  },
  {
    id: "pointer-lock.flag", row: "Pointer lock in Walk", title: "pointerLock.supported is a boolean",
    run(rig) { expect(typeof rig.platform.pointerLock.supported === "boolean", "pointerLock.supported is " + json(rig.platform.pointerLock.supported)); },
  },
  {
    id: "full-screen.enter-sync", row: "Full screen in TV mode", title: "enter() asks before it returns and resolves true; onChange hears it start, and hears the person or leave() end it, until it unsubscribes",
    async run(rig) {
      const f = rig.platform.fullScreen, heard: boolean[] = [];
      const stop = f.onChange((on) => heard.push(on));
      const p = f.enter("stage");
      expect(json(callsOf(rig, "full-screen").map((c) => c.detail)) === '["stage"]', "full screen had not been asked for when enter() returned; browsers refuse a request that starts after an await");
      expect((await within(p, 2000, "enter()")) === true, "a granted enter() must resolve true");
      await tick();
      expect(json(heard) === "[true]", "the handler heard " + json(heard) + " when full screen started; want [true]");
      await rig.endFullScreen();
      expect(json(heard) === "[true,false]", "the handler heard " + json(heard) + " after the person ended full screen; want [true,false]");
      await within(f.enter("stage"), 2000, "enter()");
      await tick(); f.leave(); await tick(); await tick();
      expect(json(heard) === "[true,false,true,false]", "after leave() the handler heard " + json(heard));
      stop(); stop();
      await within(f.enter("stage"), 2000, "enter()");
      await tick(); f.leave(); await tick();
      expect(heard.length === 4, "the handler heard a change after it unsubscribed (" + json(heard) + ")");
    },
  },
  {
    id: "full-screen.refused", row: "Full screen in TV mode", title: "a refused enter() resolves false and neither throws nor rejects; leave() outside full screen does nothing",
    async run(rig) {
      rig.setRefused("full-screen", true);
      const f = rig.platform.fullScreen;
      let p: Promise<boolean>;
      try { p = f.enter("stage"); } catch (e) { return fail("enter() threw: " + (e as Error).message); }
      expect((await within(p, 2000, "enter()")) === false, "a refused enter() must resolve false");
      try { f.leave(); } catch (e) { fail("leave() threw outside full screen: " + (e as Error).message); }
    },
  },
  {
    id: "app.facts", row: "App facts", title: "the version, the target name and the online state",
    run(rig) {
      const a = rig.platform.app;
      expect(typeof a.version === "string" && /^\d+\.\d+\.\d+/.test(a.version), "version " + json(a.version));
      expect(a.target === "web" || a.target === "desktop", "target " + json(a.target));
      expect(typeof a.online() === "boolean", "online() must give a boolean");
      const stop = a.onOnlineChange(() => {});
      expect(typeof stop === "function", "onOnlineChange must return an unsubscribe function");
      stop();
    },
  },
  {
    id: "app.online-change", row: "App facts", title: "online() follows the online state, and an onOnlineChange handler hears each change until it unsubscribes",
    run(rig) {
      const a = rig.platform.app;
      const heard: boolean[] = [];
      const stop = a.onOnlineChange((on) => heard.push(on));
      rig.setOnline(false);
      expect(a.online() === false, "online() gave " + json(a.online()) + " after the host went offline");
      expect(json(heard) === "[false]", "the handler heard " + json(heard) + " when the host went offline; want [false]: a subscription that never fires leaves the editor blind to a lost connection");
      rig.setOnline(true);
      expect(a.online() === true && json(heard) === "[false,true]", "after the host came back online the handler heard " + json(heard) + " and online() gave " + json(a.online()));
      stop(); stop();
      rig.setOnline(false);
      expect(json(heard) === "[false,true]", "the handler heard a change after it unsubscribed (" + json(heard) + ")");
    },
  },
  {
    id: "accounts.members", row: "Map library, Sign-in", title: "the accounts plan's members (proposed) are both absent or both present, as the rig says; where present, they return promises",
    async run(rig) {
      const { library, signIn } = rig.platform;
      if (!rig.accounts) {
        expect(library === undefined && signIn === undefined, "no Run 1 adapter implements the accounts plan (proposed), but this one has " + json([library ? "library" : null, signIn ? "signIn" : null].filter(Boolean)));
        return;
      }
      expect(!!library && !!signIn, "this adapter says it implements the accounts plan (proposed), but it lacks " + json([library ? null : "library", signIn ? null : "signIn"].filter(Boolean)));
      expect(isThenable(library!.list()), "library.list() must return a promise");
      expect(typeof signIn!.onCallback(() => {}) === "function", "signIn.onCallback must return an unsubscribe function");
    },
  },
];

/** Run every check (or those whose id passes only) against one rig, in order, resetting it before each. Never throws. */
export async function runContract(rig: ContractRig, only?: (id: string) => boolean): Promise<CheckResult[]> {
  const out: CheckResult[] = [];
  for (const c of CHECKS) {
    if (only && !only(c.id)) continue;
    try { rig.reset(); await c.run(rig); out.push({ id: c.id, title: c.title, ok: true, detail: "" }); } catch (e) { out.push({ id: c.id, title: c.title, ok: false, detail: String((e as Error)?.message || e) }); }
  }
  try { rig.reset(); } catch (e) { /* the last check's result stands */ }
  return out;
}
