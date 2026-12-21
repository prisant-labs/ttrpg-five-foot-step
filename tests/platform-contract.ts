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
  AppFacts, BirdseyeBridge, ClipboardWriter, LibraryPutResult, LibraryRecord, LibraryStore, MapFiles, OpenedFile, OutsideLinks, Platform, PointerLockFlag, PrefKey,
  SaveOutcome, SaveRequest, ShareAddress, SignIn, SignInCallback, StartupLinks, StorageKey, SyncSlot, SyncStore, WatchedSlot,
} from "../src/platform/types";

// The shape of the interface, checked by tsc (npm run typecheck): each row of the capability table is the member named here, of the type named
// here. A change to a member's type fails the typecheck until this table changes with it, in the same pull request.
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Holds<T extends true> = T;
type InterfaceShape = [
  Holds<Same<Platform["app"], AppFacts>>,
  Holds<Same<Platform["prefs"], SyncStore<PrefKey>>>,
  Holds<Same<Platform["autosave"], SyncSlot>>,
  Holds<Same<Platform["files"], MapFiles>>,
  Holds<Same<Parameters<MapFiles["save"]>[0], SaveRequest>>,
  Holds<Same<ReturnType<MapFiles["save"]>, Promise<SaveOutcome>>>,
  Holds<Same<ReturnType<MapFiles["open"]>, Promise<OpenedFile | null>>>,
  Holds<Same<Platform["birdseye"], BirdseyeBridge>>,
  Holds<Same<BirdseyeBridge["handoff"], WatchedSlot>>,
  Holds<Same<ReturnType<BirdseyeBridge["openWindow"]>, boolean>>,
  Holds<Same<Platform["clipboard"], ClipboardWriter>>,
  Holds<Same<ReturnType<ClipboardWriter["writeText"]>, Promise<void>>>,
  Holds<Same<ReturnType<SyncStore["set"]>, void>>,
  Holds<Same<Platform["share"], ShareAddress>>,
  Holds<Same<Platform["startupLink"], StartupLinks>>,
  Holds<Same<Platform["links"], OutsideLinks>>,
  Holds<Same<Platform["pointerLock"], PointerLockFlag>>,
  Holds<Same<Platform["library"], LibraryStore | undefined>>,
  Holds<Same<ReturnType<LibraryStore["get"]>, Promise<LibraryRecord | null>>>,
  Holds<Same<ReturnType<LibraryStore["put"]>, Promise<LibraryPutResult>>>,
  Holds<Same<Platform["signIn"], SignIn | undefined>>,
  Holds<Same<Parameters<Parameters<SignIn["onCallback"]>[0]>[0], SignInCallback>>,
];

/** The calls an adapter makes to its host, each recorded when it is made. detail: the window name, the text written, the file name, the address. */
export type HostCallKind = "open-window" | "clipboard-write" | "file-picker" | "download" | "external-link";
export interface HostCall { kind: HostCallKind; detail: string }

export interface ContractRig {
  readonly name: string;
  readonly platform: Platform;
  /** Host calls in the order the adapter made them. */
  readonly calls: HostCall[];
  /** While true, every write to the backing storage fails the way a full disk does (an error named QuotaExceededError). */
  setStorageFull(full: boolean): void;
  /** While true, the host refuses that kind of call: a pop-up blocker, a denied clipboard, a blocked download, a refused outside link. */
  setRefused(kind: Exclude<HostCallKind, "file-picker">, refused: boolean): void;
  /** What the next file picker gives: a file, or null for a cancel. */
  setNextPick(file: { name: string; text: string } | null): void;
  /** Another window of the app writes (or, with null, removes) a key. Resolves once this window could have heard of it. */
  writeElsewhere(key: StorageKey, value: string | null): Promise<void>;
  /** A file arrives without a picker (a drop on the drop zone; desktop: "Open with"). Resolves once it could have been delivered. */
  arriveFile(file: { name: string; text: string }): Promise<void>;
  /** A start-up link arrives while the app runs. Resolves once it could have been delivered. */
  arriveLink(raw: string): Promise<void>;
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
    id: "files.arrivals", row: "Open a map file", title: "a file that arrives before any watcher is held for the first watcher, once; later files follow; unsubscribe stops them",
    async run(rig) {
      const early = { name: "early.battlemap.json", text: "{\"name\":\"Early\"}" };
      await rig.arriveFile(early);
      const got: OpenedFile[] = [];
      const stop = rig.platform.files.watchArrivals({ dropZone: "stage", arrive: (f) => got.push(f) });
      await new Promise((r) => setTimeout(r, 0));
      expect(got.length === 1 && sameFile(got[0], early), "the early file was not handed to the first watcher once (got " + json(got) + ")");
      await rig.arriveFile(DROP);
      expect(got.length === 2 && sameFile(got[1], DROP), "a dropped file did not arrive (got " + json(got) + ")");
      stop();
      await rig.arriveFile({ name: "late.battlemap.json", text: "{}" });
      expect(got.length === 2, "a file arrived after unsubscribe");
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
    id: "startup.initial-clear", row: "Start-up link", title: "initial() gives text; after clear() it gives \"\"",
    run(rig) {
      const s = rig.platform.startupLink;
      expect(typeof s.initial() === "string", "initial() must give a string");
      s.clear();
      expect(s.initial() === "", "after clear(), initial() gave " + json(s.initial()));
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
    id: "links.external-sync", row: "Open an outside link", title: "openExternal() starts before it returns and gives a boolean",
    run(rig) {
      const r = rig.platform.links.openExternal("https://example.org/five-foot-step");
      expect(callsOf(rig, "external-link").length === 1, "the outside link had not been opened when openExternal() returned");
      expect(typeof r === "boolean", "openExternal() gave " + json(r));
    },
  },
  {
    id: "pointer-lock.flag", row: "Pointer lock in Walk", title: "pointerLock.supported is a boolean",
    run(rig) { expect(typeof rig.platform.pointerLock.supported === "boolean", "pointerLock.supported is " + json(rig.platform.pointerLock.supported)); },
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
    id: "accounts.optional", row: "Map library, Sign-in", title: "the accounts plan's members (proposed) are optional; where present, they return promises",
    async run(rig) {
      const { library, signIn } = rig.platform;
      if (library) expect(isThenable(library.list()), "library.list() must return a promise");
      if (signIn) expect(typeof signIn.onCallback(() => {}) === "function", "signIn.onCallback must return an unsubscribe function");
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
