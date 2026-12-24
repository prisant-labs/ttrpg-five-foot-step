// The web adapter (src/platform/index.ts: web-storage.ts, web-files.ts, web-links.ts and web-misc.ts) wrapped in a contract rig
// (tests/platform-contract.ts), for stage R1.7. L1 gave it the storage part, L2 the files part, and L3 completes it: the rig runs every check
// of the contract except the three that need a file held for start(), which is a desktop idea (FILES_CHECKS, web-files-rig.ts). Three kinds of
// host give the adapter its window and document: nodeHost(), nodeFilesHost() and nodeMiscHost() are stand-ins for Vitest, and pageHost(),
// pageFilesHost() and pageMiscHost() are the page's real window, document and localStorage with spies, for the browser run
// (e2e/editor-platform-contract.cjs) in Chromium, Firefox and WebKit.
import type { ContractRig } from "../platform-contract";
import type { KeptMaps, MapFiles, Platform, StartupLinks } from "../../src/platform/types";
import { webStorage } from "../../src/platform/web-storage";
import { createWebFiles } from "../../src/platform/web-files";
import { createWebKeptMaps } from "../../src/platform/web-kept-maps";
import { createWebStartupLink, webLinks, webShare } from "../../src/platform/web-links";
import { webApp, webBirdseyeWindow, webClipboard, webFullScreen, webPointerLock } from "../../src/platform/web-misc";
import { memoryRig } from "./memory-platform";
import type { WebStorageHost } from "./web-storage-rig";
import { FILES_CHECKS, type WebFilesHost } from "./web-files-rig";
import type { WebMiscHost } from "./web-misc-rig";

/** The ids of the checks the web rig runs: every check but the files checks that need a file held for start() (see FILES_CHECKS). */
export const WEB_CHECKS = (id: string): boolean => !/^files\./.test(id) || FILES_CHECKS(id);

/** The checks the web rig runs in Node, which has no IndexedDB: every check but the kept maps' (kept.*). The browser run has the real one. */
export const WEB_NODE_CHECKS = (id: string): boolean => WEB_CHECKS(id) && !/^kept\./.test(id);

/** The web adapter's rig. Each make... is given the rig's list of host calls, so a host records into the same list the checks read. */
export function webRig(
  name: string, host: WebStorageHost, makeFilesHost: (calls: ContractRig["calls"]) => WebFilesHost, makeMiscHost: (calls: ContractRig["calls"]) => WebMiscHost,
): ContractRig {
  const base = memoryRig(name);
  const files = makeFilesHost(base.calls);
  const misc = makeMiscHost(base.calls);
  // Each check gets parts with no state left over from the one before: a new adapter, behind members that always call the current one.
  let current: MapFiles = createWebFiles();
  const filesPart: MapFiles = {
    open: () => current.open(),
    save: (request) => current.save(request),
    watchArrivals: (watcher) => current.watchArrivals(watcher),
    takeHeld: () => current.takeHeld(),
  };
  // A database of its own for each check, because a reset is synchronous and emptying a database is not. The browser context goes away with them.
  let run = 0;
  const freshKept = () => createWebKeptMaps("contract-kept-maps-" + (++run));
  let kept: KeptMaps = freshKept();
  const keptPart: KeptMaps = { list: () => kept.list(), get: (id) => kept.get(id), put: (draft, rev) => kept.put(draft, rev), remove: (id, rev) => kept.remove(id, rev) };
  /** A fresh start-up link part that has begun, as the editor's start() begins it: it reads the address bar and listens from here on. */
  const freshLink = () => { const link = createWebStartupLink(); link.pending(); return link; };
  let link = freshLink();
  const linkPart: StartupLinks = {
    initial: () => link.initial(), clear: () => link.clear(), pending: () => link.pending(), take: () => link.take(), onArrive: (h) => link.onArrive(h),
  };
  const platform: Platform = {
    app: webApp,
    prefs: webStorage.prefs,
    autosave: webStorage.autosave,
    autosaveMark: webStorage.autosaveMark,
    keptMaps: keptPart,
    files: filesPart,
    birdseye: { ...webStorage.birdseye, ...webBirdseyeWindow },
    clipboard: webClipboard,
    share: webShare,
    startupLink: linkPart,
    links: webLinks,
    pointerLock: webPointerLock,
    fullScreen: webFullScreen,
  };
  const newLink = () => { link.dispose(); link = freshLink(); };
  return {
    ...base,
    name,
    platform,
    remembersPlaces: false,
    setStorageFull: (on) => host.setFull(on),
    setRefused(kind, on) { if (kind === "download") files.setRefused(on); else misc.setRefused(kind, on); },
    setNextPick: (file) => files.setNextPick(file),
    arriveFile: (file) => files.drop(file),
    setInitialLink(raw) { misc.setAddressHash(raw); newLink(); },
    arriveLink: (raw) => misc.arriveHash(raw),
    setOnline: (on) => misc.setOnline(on),
    endFullScreen: () => misc.endFullScreen(),
    readHandoffInOpenedWindow: async () => misc.readInOpenedWindow(webStorage.birdseye.handoff.key),
    async writeElsewhere(key, value) { host.put(key, value); host.fire(key, host.area); },
    async clearElsewhere() { host.clear(); host.fire(null, host.area); },
    reset() { host.setFull(false); host.clear(); base.reset(); files.reset(); misc.reset(); current = createWebFiles(); kept = freshKept(); newLink(); },
  };
}
