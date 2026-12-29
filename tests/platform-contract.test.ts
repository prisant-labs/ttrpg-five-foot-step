// Stage R1.7 (platform layer): the platform contract in Vitest, and the static guards of the layer.
//   1. The contract (tests/platform-contract.ts) against every rig that runs in Node: the in-memory reference rig, the web adapter over stand-ins (L1 to L3), and the desktop stub (L4: ten checks, the rest need a host).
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
import { TOWN_STORE_CHECKS, memoryTowns } from "./helpers/memory-towns";
import { PAGE_RIGS } from "./helpers/platform-contract-page";
import { STORAGE_CHECKS, nodeHost } from "./helpers/web-storage-rig";
import { FILES_CHECKS, nodeFilesHost } from "./helpers/web-files-rig";
import { nodeMiscHost } from "./helpers/web-misc-rig";
import { WEB_CHECKS, WEB_NODE_CHECKS, webRig } from "./helpers/web-rig";
import { DESKTOP_CHECKS, DESKTOP_SKIPPED, desktopRig } from "./helpers/desktop-rig";
import { DESKTOP_STUB_MARKER, createDesktopStub } from "../src/platform/desktop";
import { webStorage } from "../src/platform/web-storage";
import { createWebFiles } from "../src/platform/web-files";
import { createWebKeptMaps } from "../src/platform/web-kept-maps";
import { createWebStartupLink, webLinks, webShare } from "../src/platform/web-links";
import { webApp, webBirdseyeWindow, webClipboard, webPointerLock } from "../src/platform/web-misc";
import { linkKeys, routeStartupLink, type LinkClaimant } from "../src/platform/startup-link";
import { Generators } from "../src/core/generators";
import type { LibraryStore, OpenedFile, Platform, PrefKey, SaveOutcome, SignIn, Unsubscribe } from "../src/platform/types";

const repo = path.resolve(__dirname, "..");

/** The rigs that run in Node. L1 added the web adapter's storage part over a stand-in window and localStorage, L2 its files part over a stand-in
    document (a hidden file input, a download link, the drop zone, URL.createObjectURL); L3 adds stand-ins for location, history, navigator and window.open. */
function webOnStandIns(name: string): ContractRig {
  const host = nodeHost(); host.install();
  return webRig(name, host, (calls) => { const files = nodeFilesHost(calls); files.install(); return files; }, (calls) => nodeMiscHost(host, calls));
}
const NODE_RIGS: Record<string, () => ContractRig> = {
  memory: () => memoryRig(),
  web: () => webOnStandIns("web (stand-in window, localStorage and document)"),
  desktop: () => desktopRig(),
};
/** The checks a rig runs: the web adapter runs every check but the three held-file checks of a desktop idea (WEB_CHECKS). */
const RUNS: Record<string, (id: string) => boolean> = { web: WEB_NODE_CHECKS, desktop: DESKTOP_CHECKS };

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
  it("the web rig runs eight storage checks, eight files checks, and every other check of the contract", () => {
    expect(CHECKS.filter((c) => STORAGE_CHECKS(c.id)).map((c) => c.id)).toEqual(["prefs.roundtrip", "prefs.full-throws", "autosave.roundtrip", "autosave.full-throws", "autosave.mark", "prefs.changed-elsewhere", "handoff.full-throws", "handoff.changed-elsewhere"]);
    expect(CHECKS.filter((c) => WEB_CHECKS(c.id) && !WEB_NODE_CHECKS(c.id)).map((c) => c.id)).toEqual(["kept.roundtrip", "kept.gone-revision", "kept.full-rejects"]); // the browser run has these
    // The two held-file checks are left out: a file held for start() ("Open with") is a desktop idea. The web part's drop watcher is tested below.
    expect(CHECKS.filter((c) => FILES_CHECKS(c.id)).map((c) => c.id)).toEqual(["files.open-starts-picker", "files.open-cancel", "files.save-starts-download", "files.save-png-bytes", "files.save-blocked", "files.save-handle", "files.save-png-no-handle", "files.save-overlap"]);
    expect(CHECKS.filter((c) => WEB_CHECKS(c.id)).length).toBe(CHECKS.length - 2);
    expect(CHECKS.filter((c) => !WEB_CHECKS(c.id)).map((c) => c.id)).toEqual(["files.arrivals", "files.held-take"]);
    expect(CHECKS.filter((c) => /^files\./.test(c.id) && !FILES_CHECKS(c.id)).map((c) => c.id)).toEqual(["files.arrivals", "files.held-take"]);
  });
  it("the desktop stub rig (L4) runs the checks that need no host, and every skipped check names a real check and a reason", () => {
    const ids = new Set(CHECKS.map((c) => c.id));
    for (const [id, why] of Object.entries(DESKTOP_SKIPPED)) { expect(ids.has(id), id).toBe(true); expect(why.length, id).toBeGreaterThan(10); }
    expect(CHECKS.filter((c) => DESKTOP_CHECKS(c.id)).map((c) => c.id)).toEqual(["prefs.roundtrip", "autosave.roundtrip", "autosave.mark", "kept.roundtrip", "kept.gone-revision", "files.open-cancel", "birdseye.open-window-refused", "clipboard.refused",
      "share.base", "links.external-refused", "pointer-lock.flag", "full-screen.refused", "app.facts", "accounts.members"]);
    expect(Object.keys(DESKTOP_SKIPPED).length + CHECKS.filter((c) => DESKTOP_CHECKS(c.id)).length).toBe(CHECKS.length);
  });
  it("the desktop stub says target desktop, carries the marker, and refuses what it cannot do", async () => {
    const p = desktopRig().platform;
    expect(p.app.target).toBe("desktop");
    expect(createDesktopStub().app.version).toContain(DESKTOP_STUB_MARKER);
    expect(await p.files.save({ suggestedName: "a.json", mime: "application/json", data: "{}" })).toEqual({ status: "unavailable", reason: "no-route" });
    expect(p.birdseye.openWindow("x/", "w")).toBe(false);
    expect(p.links.openExternal("https://example.com/")).toBe(false);
    p.prefs.set("gridwalk.style", "\"tactical\""); expect(p.prefs.get("gridwalk.style")).toBe("\"tactical\"");
  });
  it("src/platform/index.ts picks the web adapter when the build sets no target", async () => {
    const { platform } = await import("../src/platform/index");
    expect(platform.app.target).toBe("web");
    expect(platform.app.version).not.toContain(DESKTOP_STUB_MARKER);
  });
  it("covers every row of the capability table", () => {
    const rows = new Set(CHECKS.flatMap((c) => c.row.split(", ")));
    for (const row of ["Preferences", "Autosave slot", "Earlier maps", "Map library", "Open a map file", "Save a map file", "Export a PNG", "Open Bird's-eye", "Clipboard",
      "Public address for share links", "Start-up link", "Sign-in", "Open an outside link", "Pointer lock in Walk", "Full screen in TV mode", "App facts"]) expect(rows.has(row), row).toBe(true);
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
  it("a missing or blocked IndexedDB rejects each call of the kept maps, and nothing is opened at import", async () => {
    const host = nodeHost(); host.install(); // no indexedDB in this window
    const missing = createWebKeptMaps();
    for (const call of [() => missing.list(), () => missing.get("a"), () => missing.remove("a")]) await expect(call()).rejects.toThrow();
    Object.defineProperty(host.win, "indexedDB", { get() { throw new Error("blocked"); } });
    await expect(createWebKeptMaps().list()).rejects.toThrow("blocked");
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
  { name: "enter awaits before it asks for full screen", check: "full-screen.enter-sync", detail: /had not been asked for/,
    edit: (p) => ({ fullScreen: { ...p.fullScreen, enter: (id) => later(() => p.fullScreen.enter(id)) } }) },
  { name: "a refused full screen rejects", check: "full-screen.refused", detail: /refused/,
    edit: (p) => ({ fullScreen: { ...p.fullScreen, enter: (id) => p.fullScreen.enter(id).then((on) => { if (!on) throw new Error("full screen was refused"); return on; }) } }) },
  { name: "writeText awaits before the clipboard write", check: "clipboard.write-sync", detail: /had not started/,
    edit: (p) => ({ clipboard: { writeText: (t) => later(() => p.clipboard.writeText(t)) } }) },
  { name: "open awaits before the picker", check: "files.open-starts-picker", detail: /picker had not started/,
    edit: (p) => ({ files: { ...p.files, open: () => later(() => p.files.open()) } }) },
  { name: "save awaits before the download", check: "files.save-starts-download", detail: /download had not started/,
    edit: (p) => ({ files: { ...p.files, save: (r) => later(() => p.files.save(r)) } }) },
  /* the kept maps */
  { name: "a save of a kept map swallows a full disk", check: "kept.full-rejects", detail: /never be swallowed/,
    edit: (p) => ({ keptMaps: { ...p.keptMaps, put: (d, r) => p.keptMaps.put(d, r).catch(() => ({ id: d.id, rev: r ?? 1, copied: false })) } }) },
  { name: "a save from an old revision overwrites the other window's version", check: "kept.gone-revision", detail: /gave|overwritten/,
    edit: (p) => ({ keptMaps: { ...p.keptMaps, put: async (d, r) => p.keptMaps.put(d, (await p.keptMaps.get(d.id))?.rev ?? r) } }) },
  { name: "a removal ignores the revision it names", check: "kept.roundtrip", detail: /must remove nothing/,
    edit: (p) => ({ keptMaps: { ...p.keptMaps, remove: (id) => p.keptMaps.remove(id) } }) },
  { name: "the note beside the autosave goes into the autosave slot", check: "autosave.mark", detail: /leave the slot alone/,
    edit: (p) => ({ autosaveMark: { key: "gridwalk.autosave.kept.v1", read: () => p.autosave.read(), write: (t) => p.autosave.write(t) } }) },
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
  /* L3: the read end of the hand-over, a refused outside link, the online state */
  { name: "the hand-over write goes to another slot, so the opened window reads nothing", check: "birdseye.handoff-read", detail: /read null/,
    edit: (p) => ({ birdseye: { ...p.birdseye, handoff: { ...p.birdseye.handoff, write: (t) => p.autosave.write(t) } } }) },
  { name: "the hand-over slot keeps only its first text, so a later write never reaches the opened window", check: "birdseye.handoff-read", detail: /a second write was not what the opened window read next/,
    edit: (p) => { let first = true; return { birdseye: { ...p.birdseye, handoff: { ...p.birdseye.handoff, write: (t) => { if (first) { first = false; p.birdseye.handoff.write(t); } } } } }; } },
  { name: "openExternal gives true for a link the host refused", check: "links.external-refused", detail: /refused outside link gave true/,
    edit: (p) => ({ links: { openExternal: (u) => { p.links.openExternal(u); return true; } } }) },
  { name: "openExternal throws when the host refuses", check: "links.external-refused", detail: /openExternal\(\) threw/,
    edit: (p) => ({ links: { openExternal: (u) => { if (!p.links.openExternal(u)) throw new Error("blocked"); return true; } } }) },
  { name: "the online subscription never fires", check: "app.online-change", detail: /heard \[\]/,
    edit: (p) => ({ app: { ...p.app, onOnlineChange: () => () => {} } }) },
  { name: "the online subscription keeps firing after unsubscribe", check: "app.online-change", detail: /after it unsubscribed/,
    edit: (p) => ({ app: { ...p.app, onOnlineChange: (h) => { p.app.onOnlineChange(h); return () => {}; } } }) },
  { name: "online() never changes", check: "app.online-change", detail: /online\(\) gave true after the host went offline/,
    edit: (p) => ({ app: { ...p.app, online: () => true } }) },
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

/* ---------------------------------------------------------------- the web adapter's files part: what the contract cannot see */

interface StandInElement { dispatch(type: string, ev?: Record<string, unknown>): void }
/** A web files part over the stand-in document, with the host that drives it. */
function webFilesOnStandIn() {
  const calls: ContractRig["calls"] = [];
  const host = nodeFilesHost(calls);
  host.install();
  const doc = (globalThis as unknown as { document: { getElementById(id: string): StandInElement; body: { children: (StandInElement & { tagName: string })[] } } }).document;
  const input = () => doc.body.children.find((c) => c.tagName === "INPUT")!;
  return { calls, host, files: createWebFiles(), stage: doc.getElementById("stage"), input };
}
const text = (name: string, body: string) => ({ name, text: () => Promise.resolve(body) });
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise<void>((r) => setTimeout(r, 0)); };

describe("the web adapter's files part (src/platform/web-files.ts)", () => {
  afterEach(() => { nodeFilesHost([]).uninstall(); delete (globalThis as { window?: unknown }).window; });
  it("a drop on the drop zone reaches the watcher once, with the highlight on at dragenter and off at the drop, and the browser's own handling cancelled", async () => {
    const { files, stage } = webFilesOnStandIn();
    const got: OpenedFile[] = [], hover: boolean[] = [];
    files.watchArrivals({ dropZone: "stage", hover: (o) => hover.push(o), arrive: (f) => got.push(f) });
    const prevented: string[] = [];
    const ev = (type: string) => ({ preventDefault: () => prevented.push(type), dataTransfer: { files: [text("dropped.battlemap.json", "{}")] } });
    stage.dispatch("dragenter", ev("dragenter")); stage.dispatch("dragover", ev("dragover")); stage.dispatch("drop", ev("drop"));
    expect(hover).toEqual([true, false]);
    expect(prevented).toEqual(["dragenter", "dragover", "drop"]); // a browser opens a dropped file as a page unless dragover and drop are both cancelled
    await settle();
    expect(got).toEqual([{ name: "dropped.battlemap.json", text: "{}" }]);
  });
  it("several files dropped at once arrive in one call: the .json files of them, or the first file when none is", async () => {
    const { files, stage } = webFilesOnStandIn();
    const got: unknown[] = [], read: string[] = [], file = (name: string) => ({ name, text: () => { read.push(name); return Promise.resolve("{}"); } });
    files.watchArrivals({ dropZone: "stage", arrive: (f, others) => got.push([f.name, (others || []).map((o) => o.name)]) });
    stage.dispatch("drop", { dataTransfer: { files: [file("a.png"), file("b.prebuilts.json"), file("C.JSON"), file("d.txt")] } }); await settle();
    stage.dispatch("drop", { dataTransfer: { files: [file("a.png"), file("d.txt")] } }); await settle();
    stage.dispatch("drop", { dataTransfer: { files: [file("odd-name")] } }); await settle();
    expect(got).toEqual([["b.prebuilts.json", ["C.JSON"]], ["a.png", []], ["odd-name", []]]);
    expect(read).toEqual(["b.prebuilts.json", "C.JSON", "a.png", "odd-name"]); // a folder of pictures is not read as text
    // The names that mail programs and browsers give a copy count as well. A backup, an archive or a picture beside the map does not: the map is what opens.
    got.length = 0; stage.dispatch("drop", { dataTransfer: { files: ["m.json.bak", "m.json.zip", "m.json.png", "m.json~", "m.json", "n.json.txt", "o.json (1)", "p.json(2)"].map(file) } }); await settle();
    expect(got).toEqual([["m.json", ["n.json.txt", "o.json (1)", "p.json(2)"]]]);
  });
  it("while the page is closed to files, a file is refused: no highlight, the pointer says no, the browser does not open it, and nothing arrives", async () => {
    const { files, stage } = webFilesOnStandIn();
    const got: string[] = [], hover: boolean[] = [], prevented: string[] = []; let closed = true;
    const stop = files.watchArrivals({ dropZone: "stage", closed: () => closed, hover: (o) => hover.push(o), arrive: (f) => got.push(f.name) });
    const drag = (types: string[]) => { const dataTransfer = { types, files: types.includes("Files") ? [text("x.json", "{}")] : [], dropEffect: "copy" }; for (const type of ["dragenter", "dragover", "drop"]) stage.dispatch(type, { dataTransfer, preventDefault: () => prevented.push(type) }); return dataTransfer.dropEffect; };
    expect(drag(["Files"])).toBe("none"); await settle();
    expect(got).toEqual([]); expect(hover).toEqual([]); expect(prevented).toEqual(["dragenter", "dragover", "drop"]);
    prevented.length = 0; expect(drag(["text/uri-list"])).toBe("copy"); expect(prevented).toEqual(["dragover", "drop"]); // a link is no file, and the browser must not open it either
    closed = false; hover.length = 0; expect(drag(["Files"])).toBe("copy"); await settle();
    expect(got).toEqual(["x.json"]); expect(hover).toEqual([true, false]);
    stop(); prevented.length = 0; drag(["Files"]); await settle(); expect(prevented).toEqual([]); expect(got).toEqual(["x.json"]);
  });
  it("dragged text is no file: it gives no highlight, a text field still takes it, and elsewhere the browser does not open it", () => {
    const { files, stage } = webFilesOnStandIn();
    const hover: boolean[] = [], prevented: string[] = [];
    files.watchArrivals({ dropZone: "stage", hover: (o) => hover.push(o), arrive: () => {} });
    const drag = (types: string[], field: boolean) => { for (const type of ["dragenter", "dragover", "dragleave", "drop"]) stage.dispatch(type, { target: { closest: () => (field ? {} : null) }, preventDefault: () => prevented.push(type), dataTransfer: { types, files: [] } }); };
    drag(["text/plain"], true); expect([hover, prevented]).toEqual([[], []]);
    drag(["text/uri-list"], false); expect(prevented).toEqual(["dragover", "drop"]); expect(hover).toEqual([]);
    prevented.length = 0; drag(["Files"], true); expect(prevented).toEqual(["dragenter", "dragover", "drop"]); expect(hover).toEqual([true, false]);
  });
  it("the highlight stays on while the drag is inside a child and goes off when the drag leaves the part it entered last", () => {
    const { files, stage } = webFilesOnStandIn();
    const hover: boolean[] = [], map = {}, list = {}, message = {}, on = (type: string, target: object) => stage.dispatch(type, { target });
    files.watchArrivals({ dropZone: "stage", hover: (o) => hover.push(o), arrive: () => {} });
    on("dragenter", map); on("dragenter", list); on("dragleave", map); expect(hover).toEqual([true]);
    on("dragleave", list); expect(hover).toEqual([true, false]);
    // A message that goes away under the drag never says that the drag left it.
    hover.length = 0; on("dragenter", map); on("dragenter", message); on("dragleave", map); on("dragenter", map); on("dragleave", map); expect(hover).toEqual([true, false]);
    // A drop ends it, and the next drag starts afresh.
    hover.length = 0; on("dragenter", map); on("dragenter", list); stage.dispatch("drop", { target: list }); on("dragenter", map); on("dragleave", map); expect(hover).toEqual([true, false, true, false]);
  });
  it("the highlight goes off when a dialog opens during the drag, and comes back when it closes", () => {
    const { files, stage } = webFilesOnStandIn();
    const hover: boolean[] = [], target = {}; let closed = false;
    files.watchArrivals({ dropZone: "stage", closed: () => closed, hover: (o) => hover.push(o), arrive: () => {} });
    stage.dispatch("dragenter", { target }); closed = true; stage.dispatch("dragover", { target }); stage.dispatch("dragover", { target }); expect(hover).toEqual([true, false]);
    closed = false; stage.dispatch("dragover", { target }); stage.dispatch("dragleave", { target }); expect(hover).toEqual([true, false, true, false]);
  });
  it("a second watcher replaces the first, a stale unsubscribe removes nothing, and after the last unsubscribe a drop goes nowhere and nothing is held", async () => {
    const { files, stage } = webFilesOnStandIn();
    const a: OpenedFile[] = [], b: OpenedFile[] = [];
    const stopA = files.watchArrivals({ dropZone: "stage", arrive: (f) => a.push(f) });
    const stopB = files.watchArrivals({ dropZone: "stage", arrive: (f) => b.push(f) });
    const drop = () => stage.dispatch("drop", { dataTransfer: { files: [text("x.json", "{}")] } });
    drop(); await settle();
    expect(a.length).toBe(0); expect(b.length).toBe(1);
    stopA(); drop(); await settle();
    expect(b.length).toBe(2);
    stopB(); stopB(); drop(); await settle();
    expect(b.length).toBe(2); expect(files.takeHeld()).toBeNull();
  });
  it("a file that cannot be read arrives as failed, with its name", async () => {
    const { files, stage } = webFilesOnStandIn();
    const got: OpenedFile[] = [];
    files.watchArrivals({ dropZone: "stage", arrive: (f) => got.push(f) });
    stage.dispatch("drop", { dataTransfer: { files: [{ name: "bad.json", text: () => Promise.reject(new Error("unreadable")) }] } });
    await settle();
    expect(got).toEqual([{ name: "bad.json", failed: true }]);
  });
  it("a file set on the page's own input with no picker waiting arrives at the watcher, as a drop does", async () => {
    const { files, input } = webFilesOnStandIn();
    const got: OpenedFile[] = [];
    // The page has a hidden file input, as index.html does (#fileInput): the first open() makes one here, so give the watcher the same page.
    const opened = files.open(); await settle(); await opened;
    files.watchArrivals({ dropZone: "stage", arrive: (f) => got.push(f) });
    const el = input() as unknown as { files: unknown; dispatch(t: string): void };
    el.files = [text("set.json", "{\"a\":1}")]; el.dispatch("change");
    await settle();
    expect(got).toEqual([{ name: "set.json", text: "{\"a\":1}" }]);
  });
  it("a file picked while open() waits goes to open() and not to the watcher, and a cancel after a pick does not resolve open() twice", async () => {
    const { files, host, input } = webFilesOnStandIn();
    const got: OpenedFile[] = [];
    files.watchArrivals({ dropZone: "stage", arrive: (f) => got.push(f) });
    host.setNextPick({ name: "keep.json", text: "{}" });
    const p = files.open();
    const first = await p;
    expect(first).toEqual({ name: "keep.json", text: "{}" });
    (input() as unknown as StandInElement).dispatch("cancel");
    await settle();
    expect(got).toEqual([]);
    expect(await p).toEqual(first);
  });
  it("a newer open() settles an older one that never heard a cancel with null", async () => {
    const { files, host } = webFilesOnStandIn();
    host.setNextPick(null);
    const older = files.open();
    const newer = files.open();
    // The older one is settled by the newer open() itself, before the host answers either picker (its answers come in a timer).
    expect(await Promise.race([older, new Promise((r) => setTimeout(() => r("still waiting"), 0))])).toBeNull();
    expect(await newer).toBeNull();
  });
  it("the hosted viewer's route: used when window.claude offers downloads, a decline is cancelled, a failure is host-failed, and no route is no-route", async () => {
    const host = nodeHost(); host.install();
    nodeFilesHost([]).install();
    const saved: { filename: string; data: unknown }[] = [];
    let behave: "ok" | "declined" | "broken" = "ok";
    (host.win as { claude?: unknown }).claude = { use: () => Promise.resolve({ save: (f: { filename: string; data: unknown }) => {
      saved.push(f);
      if (behave === "declined") return Promise.reject(Object.assign(new Error("declined"), { code: "declined" }));
      return behave === "broken" ? Promise.reject(new Error("nope")) : Promise.resolve();
    } }) };
    const files = createWebFiles();
    files.watchArrivals({ dropZone: "stage", arrive: () => {} }); // the editor looks the route up here, at start
    const ok = await files.save({ suggestedName: "keep.battlemap.json", mime: "application/json", data: "{\"name\":\"Keep\"}" });
    expect(ok).toEqual({ status: "saved" });
    expect(saved[0].filename).toBe("keep.battlemap.json");
    expect(saved[0].data).toBe("{\"name\":\"Keep\"}"); // a map goes to the host as text
    await files.save({ suggestedName: "keep.png", mime: "image/png", data: new Uint8Array([137, 80]) });
    expect(saved[1].data instanceof Blob && (saved[1].data as Blob).type === "image/png").toBe(true); // a picture goes as a Blob
    behave = "declined";
    expect(await files.save({ suggestedName: "x.battlemap.json", mime: "application/json", data: "{}" })).toEqual({ status: "cancelled" });
    behave = "broken";
    expect(await files.save({ suggestedName: "x.battlemap.json", mime: "application/json", data: "{}" })).toEqual({ status: "unavailable", reason: "host-failed" });
    (host.win as { claude?: unknown }).claude = { use: () => Promise.resolve(null) };
    expect(await createWebFiles().save({ suggestedName: "x.battlemap.json", mime: "application/json", data: "{}" })).toEqual({ status: "unavailable", reason: "no-route" });
  });
  it("save() never throws and never rejects, even with no document at all", async () => {
    delete (globalThis as { document?: unknown }).document;
    const out = await createWebFiles().save({ suggestedName: "x.battlemap.json", mime: "application/json", data: "{}" });
    expect(out).toEqual({ status: "unavailable", reason: "blocked" });
  });
});

/* ---------------------------------------------------------------- the web adapter's links and window parts: what the contract cannot see */

describe("the web adapter's links and window parts (src/platform/web-links.ts, web-misc.ts)", () => {
  afterEach(() => { delete (globalThis as { window?: unknown }).window; });
  /** The stand-in window, with stand-ins for location, history, navigator and window.open on it. */
  function standIn() {
    const host = nodeHost(); host.install();
    const calls: ContractRig["calls"] = [];
    const misc = nodeMiscHost(host, calls);
    return { host, calls, misc, win: host.win as Record<string, any> };
  }
  it("a link on the address when the page starts is pending and initial, and take() gives it once and clears the address", () => {
    const { misc, win } = standIn();
    misc.setAddressHash("#v=2&s=dungeon");
    const link = createWebStartupLink();
    expect(link.initial()).toBe("#v=2&s=dungeon");
    expect(link.pending()).toBe("#v=2&s=dungeon");
    expect(link.take()).toBe("#v=2&s=dungeon");
    expect(link.take()).toBeNull();
    expect(win.location.hash).toBe("");
    expect(link.initial()).toBe("");
    link.dispose();
  });
  it("an empty fragment (#) is no link", () => {
    const { misc } = standIn();
    misc.setAddressHash("#");
    const link = createWebStartupLink();
    expect(link.initial()).toBe(""); expect(link.pending()).toBeNull();
    link.dispose();
  });
  it("clear() falls back to assigning location.hash when history.replaceState throws, and never throws", () => {
    const { misc, win } = standIn();
    misc.setAddressHash("#share=abc");
    win.history = { replaceState() { throw new Error("locked down"); } };
    const link = createWebStartupLink();
    link.pending();
    expect(() => link.clear()).not.toThrow();
    expect(win.location.hash).toBe("");
    link.dispose();
  });
  it("clear() with nothing on the address leaves the history alone", () => {
    const { win } = standIn();
    let calls = 0;
    win.history = { replaceState() { calls++; } };
    const link = createWebStartupLink();
    link.clear(); link.take();
    expect(calls).toBe(0);
    link.dispose();
  });
  it("dispose() stops the listener, so a link pasted afterwards reaches nothing", async () => {
    const { misc } = standIn();
    const link = createWebStartupLink();
    const heard: string[] = [];
    link.onArrive((raw) => heard.push(raw));
    link.dispose();
    await misc.arriveHash("#share=late");
    expect(heard).toEqual([]);
  });
  it("the share address is this page over http(s), and the public site for a file: page or inside the hosted viewer", () => {
    const { win } = standIn();
    expect(webShare.base()).toEqual({ url: "https://projects.example/ttrpg-five-foot-step/", publicSite: false });
    win.claude = {};
    expect(webShare.base()).toEqual({ url: "https://projects.prisantlabs.com/ttrpg-five-foot-step/", publicSite: true });
    delete win.claude; win.location.protocol = "file:";
    expect(webShare.base().publicSite).toBe(true);
    expect(webBirdseyeWindow.canOpenViewer()).toBe(false);
    win.location.protocol = "https:";
    expect(webBirdseyeWindow.canOpenViewer()).toBe(true);
  });
  it("an outside link opens a new tab cut off from this page, and only an http(s) address opens", () => {
    const { calls, misc, win } = standIn();
    let seen: { opener: unknown } | null = null;
    const open = win.open as (u: string, n: string) => { opener: unknown } | null;
    win.open = (u: string, n: string) => { seen = open(u, n); return seen; };
    expect(webLinks.openExternal("https://example.org/readme")).toBe(true);
    expect(seen!.opener).toBeNull();
    expect(calls).toEqual([{ kind: "external-link", detail: "https://example.org/readme" }]);
    expect(webLinks.openExternal("javascript:alert(1)")).toBe(false);
    expect(webLinks.openExternal("file:///etc/passwd")).toBe(false);
    misc.setRefused("external-link", true);
    expect(webLinks.openExternal("https://example.org/readme")).toBe(false);
  });
  it("the clipboard write starts at once, and a missing clipboard is a rejected promise, never a throw", async () => {
    const { calls, win } = standIn();
    const p = webClipboard.writeText("hello");
    expect(calls).toEqual([{ kind: "clipboard-write", detail: "hello" }]);
    await p;
    win.navigator = {};
    let rejected = false;
    await webClipboard.writeText("x").catch(() => { rejected = true; });
    expect(rejected).toBe(true);
  });
  it("the app facts: the version comes from package.json through the build, the target is web, and online follows navigator.onLine", () => {
    const { misc } = standIn();
    expect(webApp.version).toBe(JSON.parse(fs.readFileSync(path.join(repo, "package.json"), "utf8")).version);
    expect(webApp.target).toBe("web");
    expect(webApp.online()).toBe(true);
    misc.setOnline(false);
    expect(webApp.online()).toBe(false);
  });
  it("pointer lock is supported where the browser has the call, and is read when asked, not at import", () => {
    expect(webPointerLock.supported).toBe(false); // Node: no HTMLElement
    const g = globalThis as unknown as { HTMLElement?: unknown };
    g.HTMLElement = function HTMLElement() {}; (g.HTMLElement as { prototype: unknown }).prototype = { requestPointerLock() {} };
    expect(webPointerLock.supported).toBe(true);
    delete g.HTMLElement;
  });
});

describe("the contract catches broken copies of the web rig", () => {
  /** The web rig with its files part changed by edit. */
  function brokenWeb(edit: (files: Platform["files"]) => Platform["files"]): ContractRig {
    const rig = webOnStandIns("web (broken)");
    return { ...rig, platform: { ...rig.platform, files: edit(rig.platform.files) } };
  }
  const WEB_DEFECTS: { name: string; check: string; detail: RegExp; edit: (f: Platform["files"]) => Platform["files"] }[] = [
    { name: "a save reports saved when the browser blocked the download", check: "files.save-blocked", detail: /a blocked save gave/,
      edit: (f) => ({ ...f, save: (r) => f.save(r).then(() => ({ status: "saved" }) as SaveOutcome) }) },
    { name: "a save invents a place on a host that remembers none", check: "files.save-handle", detail: /cannot remember a place/,
      edit: (f) => ({ ...f, save: (r) => f.save(r).then((o) => (o.status === "saved" ? { ...o, handle: "place-1" } : o)) }) },
    { name: "a save awaits before it starts the download", check: "files.save-starts-download", detail: /download had not started/,
      edit: (f) => ({ ...f, save: (r) => later(() => f.save(r)) }) },
    { name: "open awaits before it starts the picker", check: "files.open-starts-picker", detail: /picker had not started/,
      edit: (f) => ({ ...f, open: () => later(() => f.open()) }) },
    { name: "a PNG save is handed back a map handle", check: "files.save-png-no-handle", detail: /no handle|must be saved with no handle/,
      edit: (f) => ({ ...f, save: (r) => f.save(r).then((o) => (r.mime === "image/png" && o.status === "saved" ? { ...o, handle: "place-1" } : o)) }) },
  ];
  for (const d of WEB_DEFECTS) {
    it(d.name + " fails " + d.check, async () => {
      const r = await runOne(brokenWeb(d.edit), d.check);
      expect(r.ok).toBe(false);
      expect(r.detail).toMatch(d.detail);
    });
  }
  it("the unbroken web rig passes each of those checks", async () => {
    for (const d of WEB_DEFECTS) expect((await runOne(brokenWeb((f) => f), d.check)).ok, d.check).toBe(true);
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
  it("never throws, and gives back the text it was given", async () => {
    await fc.assert(fc.property(fc.string(), (s) => {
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
  "gridwalk.autosave.kept.v1", // which kept map the autosave belongs to (the lost-map fix)
  "gridwalk.autosave.v1",
  "gridwalk.b3d.",
  "gridwalk.collapsed",
  "gridwalk.fpDetail",
  "gridwalk.fpMouse",
  "gridwalk.fpSmooth",
  "gridwalk.handoff3d",
  "gridwalk.levels3d",
  "gridwalk.libOpen",
  "gridwalk.namedCreatures", // what a Player copy and the standees show for a creature the DM named
  "gridwalk.newMapStarter",
  "gridwalk.panel",
  "gridwalk.prebuilts", // the prebuilts the DM saved from an area of a map (#43)
  "gridwalk.readings", // Preferences: show speed readings in Walk and Bird's-eye
  "gridwalk.reduceMotion",
  "gridwalk.style",
  "gridwalk.tvScale", // TV mode: how wide a bank card is on this screen, with the device pixel ratio it was matched at
];

/** The town editor has a door of its own (src/platform/town.ts), so its store is no member of Platform. The same checks run on each browser's IndexedDB in
    e2e/town-editor.cjs, and so do the texts a closing page leaves behind, the picture picker, dropped files and the way to a battle map. */
describe("the town store (KeptTowns), in memory", () => {
  for (const c of TOWN_STORE_CHECKS) it(c.title, async () => { expect(await c.run(memoryTowns().towns)).toEqual(c.expect); });
});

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
