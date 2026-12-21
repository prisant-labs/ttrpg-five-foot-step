// The web adapter (src/platform/web-storage.ts and src/platform/web-files.ts) wrapped in a contract rig (tests/platform-contract.ts), for
// stage R1.7. L1 gave it the storage part, L2 adds the files part. It runs the storage checks (prefs.*, autosave.*, handoff.*) and the files
// checks that apply to the web (FILES_CHECKS); the Bird's-eye window, the clipboard, the link and the app facts are the in-memory reference's
// until L3, and no check that reaches them is run (runContract's second argument keeps them out). Two kinds of host give the adapter its window
// and document: nodeHost() and nodeFilesHost() are stand-ins for Vitest, and pageHost() and pageFilesHost() are the page's real window,
// document and localStorage with spies, for the browser run (e2e/editor-platform-contract.cjs) in Chromium, Firefox and WebKit.
import type { ContractRig } from "../platform-contract";
import type { MapFiles, Platform } from "../../src/platform/types";
import { webStorage } from "../../src/platform/web-storage";
import { createWebFiles } from "../../src/platform/web-files";
import { memoryRig } from "./memory-platform";
import { STORAGE_CHECKS, type WebStorageHost } from "./web-storage-rig";
import { FILES_CHECKS, type WebFilesHost } from "./web-files-rig";

/** The ids of the checks the web rig runs. */
export const WEB_CHECKS = (id: string): boolean => STORAGE_CHECKS(id) || FILES_CHECKS(id);

/** The web adapter's rig. makeFilesHost is given the rig's list of host calls, so a host records into the same list the checks read. */
export function webRig(name: string, host: WebStorageHost, makeFilesHost: (calls: ContractRig["calls"]) => WebFilesHost): ContractRig {
  const base = memoryRig(name);
  const files = makeFilesHost(base.calls);
  // Each check gets a files part with no state left over from the one before: a new adapter, behind members that always call the current one.
  let current: MapFiles = createWebFiles();
  const filesPart: MapFiles = {
    open: () => current.open(),
    save: (request) => current.save(request),
    watchArrivals: (watcher) => current.watchArrivals(watcher),
    takeHeld: () => current.takeHeld(),
  };
  const platform: Platform = {
    ...base.platform, prefs: webStorage.prefs, autosave: webStorage.autosave, files: filesPart,
    birdseye: { ...base.platform.birdseye, handoff: webStorage.birdseye.handoff },
  };
  return {
    ...base,
    name,
    platform,
    remembersPlaces: false,
    setStorageFull: (on) => host.setFull(on),
    setRefused(kind, on) { if (kind === "download") files.setRefused(on); else base.setRefused(kind, on); },
    setNextPick: (file) => files.setNextPick(file),
    arriveFile: (file) => files.drop(file),
    async writeElsewhere(key, value) { host.put(key, value); host.fire(key, host.area); },
    async clearElsewhere() { host.clear(); host.fire(null, host.area); },
    reset() { host.setFull(false); host.clear(); base.reset(); files.reset(); current = createWebFiles(); },
  };
}
