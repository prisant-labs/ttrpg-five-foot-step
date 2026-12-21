// Stage R1.7 (platform layer): the platform contract in Vitest, and the static guards of the layer.
//   1. The contract (tests/platform-contract.ts) against every rig that runs in Node. L0: the in-memory reference rig.
//   2. The contract catches broken adapters: copies of the reference rig that swallow a full disk, await before a pop-up, a clipboard write,
//      the picker or a download, lose or repeat a held file or link, forget a save's place, mix up two saves in flight, or miss a change made
//      in another window, each fail the check named for it. These are the planted defects, kept.
//   3. The start-up link router (src/platform/startup-link.ts), including a key this build does not know.
//   4. The gridwalk.* storage keys named anywhere in src/: the frozen list (acceptance criterion 3).
//   5. src/platform/types.ts names no browser type.
//   6. The import rules of src/platform/ in config/dependency-cruiser.cjs fail on planted imports.
// docs/TESTING.md ("The platform contract") says what each part proves at L0 and after each of L1 to L4.
import { afterEach, describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CHECKS, runContract, type ContractRig } from "./platform-contract";
import { memoryRig } from "./helpers/memory-platform";
import { PAGE_RIGS } from "./helpers/platform-contract-page";
import { STORAGE_CHECKS, nodeHost, webStorageRig } from "./helpers/web-storage-rig";
import { webStorage } from "../src/platform/web-storage";
import { linkKeys, routeStartupLink, type LinkClaimant } from "../src/platform/startup-link";
import { Generators } from "../src/core/generators";
import type { LibraryStore, OpenedFile, Platform, PrefKey, SaveOutcome, SignIn, Unsubscribe } from "../src/platform/types";

const repo = path.resolve(__dirname, "..");

/** The rigs that run in Node. L1 adds the web adapter's storage part over a stand-in window and localStorage; L2 and L3 add stand-ins for window.open and the rest. */
const NODE_RIGS: Record<string, () => ContractRig> = {
  memory: () => memoryRig(),
  "web storage": () => { const host = nodeHost(); host.install(); return webStorageRig("web storage (stand-in localStorage)", host); },
};
/** The checks a rig runs: the web adapter has only its storage part until L3, so only the storage checks. */
const RUNS: Record<string, (id: string) => boolean> = { "web storage": STORAGE_CHECKS };

async function runOne(rig: ContractRig, id: string) {
  const [r] = await runContract(rig, (x) => x === id);
  if (!r) throw new Error("no check with id " + id);
  return r;
}

describe("the platform contract", () => {
  for (const [name, make] of Object.entries(NODE_RIGS)) {
    describe("rig: " + name, () => {
      for (const c of CHECKS.filter((x) => !RUNS[name] || RUNS[name](x.id))) {
        it(c.id + ": " + c.title, async () => {
          const r = await runOne(make(), c.id);
          expect(r.ok, r.detail).toBe(true);
        });
      }
    });
  }
  it("every rig the browser page runs also passes in Node, where it can", async () => {
    // The in-memory rig needs no browser; a rig that does (the web adapter's, from L1) is skipped here by name.
    for (const [name, rig] of Object.entries(PAGE_RIGS)) {
      if (name !== "memory") continue;
      const failed = (await runContract(rig.make(), rig.only)).filter((r) => !r.ok);
      expect(failed, JSON.stringify(failed)).toEqual([]);
    }
  });
  it("the web rig runs seven storage checks and no others", () => {
    expect(CHECKS.filter((c) => STORAGE_CHECKS(c.id)).map((c) => c.id)).toEqual(["prefs.roundtrip", "prefs.full-throws", "autosave.roundtrip", "autosave.full-throws", "prefs.changed-elsewhere", "handoff.full-throws", "handoff.changed-elsewhere"]);
  });
  it("covers every row of the capability table", () => {
    const rows = new Set(CHECKS.flatMap((c) => c.row.split(", ")));
    for (const row of ["Preferences", "Autosave slot", "Map library", "Open a map file", "Save a map file", "Export a PNG", "Open Bird's-eye", "Clipboard",
      "Public address for share links", "Start-up link", "Sign-in", "Open an outside link", "Pointer lock in Walk", "App facts"]) expect(rows.has(row), row).toBe(true);
    expect(new Set(CHECKS.map((c) => c.id)).size).toBe(CHECKS.length);
  });
});

/* ---------------------------------------------------------------- the web adapter's storage part: what the contract cannot see */

describe("the web adapter's storage part (src/platform/web-storage.ts)", () => {
  afterEach(() => { delete (globalThis as { window?: unknown }).window; });
  it("an event from another storage area (sessionStorage) is ignored", () => {
    const host = nodeHost(); host.install();
    const heard: unknown[] = [];
    const stopPrefs = webStorage.prefs.onChangedElsewhere((k) => heard.push(k));
    const stopSlot = webStorage.birdseye.handoff.onChangedElsewhere(() => heard.push("slot"));
    host.fire("gridwalk.style", {}); host.fire("gridwalk.handoff3d", {}); host.fire(null, {});
    expect(heard).toEqual([]);
    host.fire("gridwalk.style", host.area); host.fire("somebody.else", host.area);
    expect(heard).toEqual(["gridwalk.style"]);
    stopPrefs(); stopSlot();
  });
  it("blocked storage: reading window.localStorage throws inside each call, never at import", async () => {
    const host = nodeHost();
    Object.defineProperty(host.win, "localStorage", { get() { throw new Error("blocked"); } });
    host.install();
    const { vi } = await import("vitest");
    vi.resetModules();
    const fresh = await import("../src/platform/web-storage"); // would throw here if the module touched localStorage at load
    expect(() => fresh.webStorage.prefs.get("gridwalk.style")).toThrow("blocked");
    expect(() => fresh.webStorage.autosave.write("x")).toThrow("blocked");
    const stop = fresh.webStorage.prefs.onChangedElsewhere(() => { throw new Error("must not be called"); });
    host.fire("gridwalk.style", host.area); // no window.localStorage to compare with: nothing is ours
    stop();
  });
  it("keys and encodings are the ones the editor wrote before: the slots keep their keys, text goes in and out unchanged", () => {
    const host = nodeHost(); host.install();
    expect(webStorage.autosave.key).toBe("gridwalk.autosave.v1");
    expect(webStorage.birdseye.handoff.key).toBe("gridwalk.handoff3d");
    webStorage.prefs.set("gridwalk.b3d.shadows", "0"); webStorage.autosave.write("{\"levels\":[]}");
    expect((host.win.localStorage as { getItem(k: string): string | null }).getItem("gridwalk.b3d.shadows")).toBe("0");
    expect((host.win.localStorage as { getItem(k: string): string | null }).getItem("gridwalk.autosave.v1")).toBe("{\"levels\":[]}");
  });
});

/* ---------------------------------------------------------------- planted defects, kept: each broken adapter fails its check */

/** A copy of the reference rig whose platform is changed by edit, and whose claims about itself are changed by claims. */
function broken(edit: (p: Platform) => Partial<Platform>, claims: Partial<Pick<ContractRig, "remembersPlaces" | "accounts">> = {}): ContractRig {
  const rig = memoryRig("broken");
  return { ...rig, ...claims, platform: { ...rig.platform, ...edit(rig.platform) } };
}
const swallow = (fn: () => void) => { try { fn(); } catch (e) { /* the defect: a full disk goes unnoticed */ } };
const later = async <T>(fn: () => T): Promise<Awaited<T>> => { await null; return fn() as Awaited<T>; }; // the defect: an await before the host call

const DEFECTS: { name: string; check: string; detail: RegExp; edit: (p: Platform) => Partial<Platform>; claims?: Partial<Pick<ContractRig, "remembersPlaces" | "accounts">> }[] = [
  { name: "prefs.set swallows a full disk", check: "prefs.full-throws", detail: /did not throw/,
    edit: (p) => ({ prefs: { ...p.prefs, set: (k, v) => swallow(() => p.prefs.set(k, v)) } }) },
  { name: "prefs.set returns a promise", check: "prefs.roundtrip", detail: /must return nothing/,
    edit: (p) => ({ prefs: { ...p.prefs, set: ((k: never, v: string) => later(() => p.prefs.set(k, v))) as unknown as Platform["prefs"]["set"] } }) },
  { name: "the autosave write swallows a full disk", check: "autosave.full-throws", detail: /did not throw/,
    edit: (p) => ({ autosave: { ...p.autosave, write: (t) => swallow(() => p.autosave.write(t)) } }) },
  { name: "the hand-over write swallows a full disk", check: "handoff.full-throws", detail: /did not throw/,
    edit: (p) => ({ birdseye: { ...p.birdseye, handoff: { ...p.birdseye.handoff, write: (t) => swallow(() => p.birdseye.handoff.write(t)) } } }) },
  { name: "openWindow awaits before window.open", check: "birdseye.open-window-sync", detail: /had not been opened/,
    edit: (p) => ({ birdseye: { ...p.birdseye, openWindow: ((a: string, n: string) => later(() => p.birdseye.openWindow(a, n))) as unknown as Platform["birdseye"]["openWindow"] } }) },
  { name: "writeText awaits before the clipboard write", check: "clipboard.write-sync", detail: /had not started/,
    edit: (p) => ({ clipboard: { writeText: (t) => later(() => p.clipboard.writeText(t)) } }) },
  { name: "open awaits before the picker", check: "files.open-starts-picker", detail: /picker had not started/,
    edit: (p) => ({ files: { ...p.files, open: () => later(() => p.files.open()) } }) },
  { name: "save awaits before the download", check: "files.save-starts-download", detail: /download had not started/,
    edit: (p) => ({ files: { ...p.files, save: (r) => later(() => p.files.save(r)) } }) },
  /* A4, A8: a held file */
  { name: "takeHeld loses the held file", check: "files.held-take", detail: /two watchers registered back to back must not lose it|takeHeld\(\) gave null/,
    edit: (p) => ({ files: { ...p.files, takeHeld: () => null } }) },
  { name: "watchArrivals hands the held file to arrive() in a microtask", check: "files.held-take", detail: /reached arrive\(\) after watchArrivals\(\) returned/,
    edit: (p) => ({ files: { ...p.files, watchArrivals: (w) => { const stop = p.files.watchArrivals(w); const f = p.files.takeHeld(); if (f) queueMicrotask(() => w.arrive(f)); return stop; } } }) },
  { name: "a second watcher replaced before the microtask drops the held file", check: "files.held-take", detail: /reached arrive\(\)|must not lose it/,
    edit: (p) => { let current: unknown = null; return { files: { ...p.files, watchArrivals: (w) => { current = w; const f = p.files.takeHeld(); if (f) queueMicrotask(() => { if (current === w) w.arrive(f); }); return p.files.watchArrivals(w); } } }; } },
  { name: "takeHeld gives the held file twice", check: "files.held-take", detail: /a second time/,
    edit: (p) => { let seen: OpenedFile | null = null; return { files: { ...p.files, takeHeld: () => { const f = p.files.takeHeld(); if (f) seen = f; return f ?? seen; } } }; } },
  { name: "the first watcher keeps receiving files after a second replaced it", check: "files.arrivals", detail: /replaced watcher still received/,
    edit: (p) => { const all = new Set<(f: OpenedFile) => void>(); let stop: Unsubscribe | null = null;
      return { files: { ...p.files, watchArrivals: (w) => { all.add(w.arrive); stop ??= p.files.watchArrivals({ dropZone: w.dropZone, arrive: (f) => all.forEach((h) => h(f)) }); return () => { all.delete(w.arrive); }; } } }; } },
  /* A1: a save's place */
  { name: "a save with a handle asks for a place again", check: "files.save-handle", detail: /asked for a place again/,
    edit: (p) => ({ files: { ...p.files, save: (r) => p.files.save({ ...r, handle: undefined }) } }) },
  { name: "a save with no handle never asks", check: "files.save-handle", detail: /must ask for a place/,
    edit: (p) => ({ files: { ...p.files, save: () => Promise.resolve({ status: "saved", handle: "place-1" } as SaveOutcome) } }) },
  { name: "Save As ignores saveAs", check: "files.save-handle", detail: /saveAs must ask/,
    edit: (p) => ({ files: { ...p.files, save: (r) => p.files.save({ ...r, saveAs: false }) } }) },
  { name: "open gives no handle", check: "files.save-handle", detail: /open\(\) gave the handle/,
    edit: (p) => ({ files: { ...p.files, open: () => p.files.open().then((f) => (f && "text" in f ? { name: f.name, text: f.text } : f)) } }) },
  { name: "a PNG save is given a map handle back", check: "files.save-png-no-handle", detail: /gave no handle|must be saved with no handle/,
    edit: (p) => ({ files: { ...p.files, save: (r) => p.files.save(r).then((o) => (r.mime === "image/png" && o.status === "saved" ? { ...o, handle: "place-1" } : o)) } }) },
  { name: "a PNG save with a map handle reuses the place without asking", check: "files.save-png-no-handle", detail: /must still ask for a place/,
    edit: (p) => ({ files: { ...p.files, save: (r) => (r.mime === "image/png" && r.handle ? Promise.resolve({ status: "saved" } as SaveOutcome) : p.files.save(r)) } }) },
  /* A5: two saves in flight */
  { name: "two overlapping saves share one outcome", check: "files.save-overlap", detail: /overlapping saves/,
    edit: (p) => { let last: SaveOutcome | null = null; return { files: { ...p.files, save: async (r) => { last = await p.files.save(r); await null; return last; } } }; } },
  /* A2, A3: the start-up link */
  { name: "initial() always gives an empty link", check: "startup.initial-clear", detail: /initial\(\) gave/,
    edit: (p) => ({ startupLink: { ...p.startupLink, initial: () => "" } }) },
  { name: "clear() does nothing", check: "startup.initial-clear", detail: /after clear\(\)/,
    edit: (p) => ({ startupLink: { ...p.startupLink, clear: () => {} } }) },
  { name: "clear() drops the pending link", check: "startup.pending-survives", detail: /survive clear\(\)/,
    edit: (p) => ({ startupLink: { ...p.startupLink, clear: () => { p.startupLink.take(); } } }) },
  { name: "take() leaves the link pending", check: "startup.pending-survives", detail: /once, then null/,
    edit: (p) => ({ startupLink: { ...p.startupLink, take: () => p.startupLink.pending() } }) },
  { name: "take() leaves the link on the address", check: "startup.pending-survives", detail: /off the address/,
    edit: (p) => { let shown = ""; return { startupLink: { ...p.startupLink, initial: () => { const v = p.startupLink.initial(); if (v !== "") shown = v; return v !== "" ? v : shown; }, clear: () => { shown = ""; p.startupLink.clear(); } } }; } },
  { name: "a link that arrives with no handler is lost", check: "startup.arrive-held", detail: /exactly once/,
    edit: (p) => ({ startupLink: { ...p.startupLink, onArrive: (h) => { let first = true; return p.startupLink.onArrive((raw) => { if (first) { first = false; return; } h(raw); }); } } }) },
  { name: "a held link is delivered twice", check: "startup.arrive-held", detail: /exactly once/,
    edit: (p) => ({ startupLink: { ...p.startupLink, onArrive: (h) => p.startupLink.onArrive((raw) => { h(raw); h(raw); }) } }) },
  { name: "a second onArrive handler does not replace the first", check: "startup.single-handler", detail: /alone/,
    edit: (p) => { const all = new Set<(raw: string) => void>(); let stop: Unsubscribe | null = null;
      return { startupLink: { ...p.startupLink, onArrive: (h) => { all.add(h); stop ??= p.startupLink.onArrive((raw) => all.forEach((x) => x(raw))); return () => { all.delete(h); }; } } }; } },
  /* A6: a preference changed in another window */
  { name: "the preference subscription never fires", check: "prefs.changed-elsewhere", detail: /heard/,
    edit: (p) => ({ prefs: { ...p.prefs, onChangedElsewhere: () => () => {} } }) },
  { name: "the preference subscription hears this window's own writes", check: "prefs.changed-elsewhere", detail: /own writes/,
    edit: (p) => { const hs = new Set<(k: PrefKey | null) => void>(); return { prefs: { ...p.prefs, set: (k, v) => { p.prefs.set(k, v); hs.forEach((h) => h(k)); }, onChangedElsewhere: (h) => { hs.add(h); const stop = p.prefs.onChangedElsewhere(h); return () => { hs.delete(h); stop(); }; } } }; } },
  { name: "a clear elsewhere is reported with a key, not null", check: "prefs.changed-elsewhere", detail: /give null/,
    edit: (p) => ({ prefs: { ...p.prefs, onChangedElsewhere: (h) => p.prefs.onChangedElsewhere((k) => h(k ?? "gridwalk.style")) } }) },
  { name: "the preference subscription hears the hand-over slot", check: "prefs.changed-elsewhere", detail: /slot reached the preference subscriber/,
    edit: (p) => ({ prefs: { ...p.prefs, onChangedElsewhere: (h) => { const a = p.prefs.onChangedElsewhere(h); const b = p.birdseye.handoff.onChangedElsewhere(() => h("gridwalk.handoff3d" as PrefKey)); return () => { a(); b(); }; } } }) },
  /* A7: members the rig does not claim, and members that are not what they claim to be */
  { name: "a Run 1 adapter has a library member", check: "accounts.members", detail: /no Run 1 adapter implements/,
    edit: (p) => ({ library: { list: () => Promise.resolve([]), get: () => Promise.resolve(null), put: () => Promise.resolve({ status: "saved", localRev: 1 }), remove: () => Promise.resolve() } as LibraryStore }) },
  { name: "an accounts adapter lacks sign-in", check: "accounts.members", detail: /lacks/, claims: { accounts: true },
    edit: (p) => ({ library: { list: () => Promise.resolve([]), get: () => Promise.resolve(null), put: () => Promise.resolve({ status: "saved", localRev: 1 }), remove: () => Promise.resolve() } as LibraryStore, signIn: p.signIn }) },
  { name: "a library list that is not a promise", check: "accounts.members", detail: /must return a promise/, claims: { accounts: true },
    edit: () => ({ library: { list: () => [] } as unknown as LibraryStore, signIn: { start: () => Promise.resolve(), onCallback: () => () => {} } as SignIn }) },
];

describe("the contract catches broken adapters", () => {
  for (const d of DEFECTS) {
    it(d.name + " fails " + d.check, async () => {
      const r = await runOne(broken(d.edit, d.claims), d.check);
      expect(r.ok).toBe(false);
      expect(r.detail).toMatch(d.detail);
    });
  }
  it("the reference rig passes each of those checks", async () => {
    for (const d of DEFECTS) expect((await runOne(memoryRig(), d.check)).ok, d.check).toBe(true);
  });
});

/* ---------------------------------------------------------------- the start-up link router */

const MAP: LinkClaimant = { name: "map", keys: ["v", "s", "seed", "w", "h", "l", "d", "z"] };
const SHARE: LinkClaimant = { name: "share", keys: ["share"] };

describe("routeStartupLink", () => {
  it("gives none for an empty link", () => {
    expect(routeStartupLink("", [MAP])).toEqual({ kind: "none" });
    expect(routeStartupLink("#", [MAP])).toEqual({ kind: "none" });
  });
  it("gives a generated-map link, as Generators.encodeLink writes it, to the map claimant with no unknown key, raw unchanged", () => {
    const hash = "#" + Generators.encodeLink({ settingId: "dungeon", seed: "keep & tower", width: 30, height: 20, levels: 1, density: "normal", hazards: "normal" })!;
    const r = routeStartupLink(hash, [MAP]);
    expect(r).toEqual({ kind: "claimed", by: "map", raw: hash, keys: ["v", "s", "seed", "w", "h", "l", "d", "z"], unknownKeys: [] });
    expect(Generators.decodeLink(r.kind === "claimed" ? r.raw : "").ok).toBe(true);
  });
  it("accepts a key this build does not know and reports it, so a part that loads later can claim it", () => {
    expect(routeStartupLink("#share=abc123", [MAP])).toEqual({ kind: "unclaimed", raw: "#share=abc123", keys: ["share"] });
    // Today's editor still reads such a link with Generators.decodeLink and shows its reason: L3 keeps that for an unclaimed link.
    expect(Generators.decodeLink("#share=abc123")).toEqual({ ok: false, reason: "the link is missing “v”" });
  });
  it("gives the link to the first claimant that owns a key, in the order given", () => {
    expect(routeStartupLink("#share=abc123", [SHARE, MAP])).toMatchObject({ kind: "claimed", by: "share", unknownKeys: [] });
    expect(routeStartupLink("#v=2&share=x", [SHARE, MAP])).toMatchObject({ kind: "claimed", by: "share", keys: ["v", "share"] });
    expect(routeStartupLink("#v=2&share=x", [MAP, SHARE])).toMatchObject({ kind: "claimed", by: "map" });
  });
  it("lists keys no claimant owns as unknownKeys, as decodeLink ignores keys from a newer version", () => {
    expect(routeStartupLink("v=2&s=dungeon&future=1", [MAP])).toMatchObject({ kind: "claimed", by: "map", raw: "v=2&s=dungeon&future=1", unknownKeys: ["future"] });
  });
  it("reads keys once each and skips parts with no key", () => {
    expect(linkKeys("#garbage")).toEqual([]);
    expect(linkKeys("#=x&a=1&a=2&b&c=")).toEqual(["a", "c"]);
    expect(routeStartupLink("#garbage", [MAP])).toEqual({ kind: "unclaimed", raw: "#garbage", keys: [] });
  });
  it("never throws, and gives back the text it was given", () => {
    fc.assert(fc.property(fc.string(), (s) => {
      const r = routeStartupLink(s, [SHARE, MAP]);
      if (s === "" || s === "#") return r.kind === "none";
      return r.kind !== "none" && r.raw === s;
    }), { seed: 7, numRuns: 500 });
  });
});

/* ---------------------------------------------------------------- the frozen list of gridwalk.* keys (acceptance criterion 3) */

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|js)$/.test(e.name)) out.push(p);
  }
  return out;
}
/** Every string literal in src/ that starts with "gridwalk.", up to the first character that cannot be part of a key (so "gridwalk." + name gives
    "gridwalk." and `gridwalk.b3d.${k}` gives "gridwalk.b3d."), and every member of the editor's StoreKey union with the prefix it is stored under. */
function namedKeys(): string[] {
  const keys = new Set<string>();
  for (const f of sourceFiles(path.join(repo, "src"))) {
    const text = fs.readFileSync(f, "utf8");
    for (const m of text.matchAll(/["'`](gridwalk\.[A-Za-z0-9_.]*)/g)) keys.add(m[1]);
    const union = /type StoreKey = ([^;]+);/.exec(text);
    if (union) for (const m of union[1].matchAll(/"([A-Za-z0-9_]+)"/g)) keys.add("gridwalk." + m[1]);
  }
  return [...keys].sort();
}
// Measured on main at 6385030. A key added, renamed or dropped anywhere in src/ changes this list; a stage that moves storage (R1.7 L1 and L3)
// must leave it as it is. A new preference is a deliberate change: add it here in the pull request that adds it.
const FROZEN_KEYS = [
  "gridwalk.",
  "gridwalk.ambience",
  "gridwalk.ambienceVolume",
  "gridwalk.autosave.v1",
  "gridwalk.b3d.",
  "gridwalk.collapsed",
  "gridwalk.fpDetail",
  "gridwalk.fpMouse",
  "gridwalk.fpSmooth",
  "gridwalk.handoff3d",
  "gridwalk.levels3d",
  "gridwalk.libOpen",
  "gridwalk.newMapStarter",
  "gridwalk.panel",
  "gridwalk.reduceMotion",
  "gridwalk.style",
];

describe("the gridwalk.* storage keys", () => {
  it("src/ names exactly the frozen list of keys", () => {
    expect(namedKeys()).toEqual(FROZEN_KEYS);
  });
});

/* ---------------------------------------------------------------- no browser type in the interface */

describe("src/platform/types.ts", () => {
  it("names no browser type: data crosses as text, bytes and plain objects", () => {
    const code = fs.readFileSync(path.join(repo, "src/platform/types.ts"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").replace(/"[^"\n]*"/g, "\"\"");
    const found = code.match(/\b(File|FileList|Blob|Window|Document|Event|\w+Event|HTML\w*|Element|Node|DOMException|Storage|DataTransfer|Clipboard|URL|Response|ReadableStream)\b/g);
    expect(found).toBeNull();
  });
});

/* ---------------------------------------------------------------- the import rules of src/platform/ (P7, npm run check:deps) */

describe("check:deps rules for src/platform/", { timeout: 30_000 }, () => {
  const clean = path.join(repo, "tests", "fixtures", "proof-tools", "deps", "clean");
  const temps: string[] = [];
  afterEach(() => { while (temps.length) fs.rmSync(temps.pop()!, { recursive: true, force: true }); });
  function plant(files: Record<string, string>) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ffs-platform-deps-"));
    temps.push(dir);
    fs.cpSync(clean, dir, { recursive: true });
    for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), body); }
    const r = spawnSync(process.execPath, [path.join(repo, "scripts", "check-deps.mjs"), "--cwd", dir, "src"], { encoding: "utf8" });
    return { code: r.status, out: (r.stdout || "") + (r.stderr || "") };
  }
  const PLATFORM = { "src/platform/types.js": "export const T = 1;\n", "src/platform/web.js": "import { T } from \"./types.js\";\nexport const web = T;\n", "src/platform/index.js": "export { web as platform } from \"./web.js\";\n" };
  it("passes a platform layer that imports only itself, used through index", () => {
    const r = plant({ ...PLATFORM, "src/editor/use.js": "import { platform } from \"../platform/index.js\";\nexport const u = platform;\n" });
    expect(r.out).toContain("check:deps passed");
    expect(r.code).toBe(0);
  });
  it("fails when src/platform/ imports the editor (platform-is-a-leaf)", () => {
    const r = plant({ ...PLATFORM, "src/platform/bad.js": "import { Editor } from \"../editor/editor.js\";\nexport const b = Editor;\n" });
    expect(r.code).toBe(1);
    expect(r.out).toContain("platform-is-a-leaf");
  });
  it("fails when the editor imports an adapter directly (platform-adapters-private)", () => {
    const r = plant({ ...PLATFORM, "src/editor/use.js": "import { web } from \"../platform/web.js\";\nexport const u = web;\n" });
    expect(r.code).toBe(1);
    expect(r.out).toContain("platform-adapters-private");
  });
  it("fails when src/core/ imports the platform layer (core-not-to-platform)", () => {
    const r = plant({ ...PLATFORM, "src/core/use.js": "import { platform } from \"../platform/index.js\";\nexport const u = platform;\n" });
    expect(r.code).toBe(1);
    expect(r.out).toContain("core-not-to-platform");
  });
});
