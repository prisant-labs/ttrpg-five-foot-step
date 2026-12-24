// The desktop stub (src/platform/desktop.ts) wrapped in a contract rig (tests/platform-contract.ts), for stage R1.7 L4. The stub has no host, so
// the rig has nothing to drive: the methods that make a host act (a picker answer, a refusal, another window writing, a link arriving) come from the
// in-memory reference rig and reach nothing. A check that needs the host to act is left out (DESKTOP_CHECKS and DESKTOP_SKIPPED below); Run 3's real
// adapter (the desktop app, not approved) runs every check, with its own rig. Each check gets a new stub, so no state is left over from the one before.
import type { ContractRig } from "../platform-contract";
import type { Platform } from "../../src/platform/types";
import { createDesktopStub } from "../../src/platform/desktop";
import { memoryRig } from "./memory-platform";

/** The checks the stub cannot pass, and why. Each needs a host that does something, and the stub has none. */
export const DESKTOP_SKIPPED: Record<string, string> = {
  "prefs.full-throws": "the stub keeps values in memory, which is never full",
  "autosave.full-throws": "the stub keeps values in memory, which is never full",
  "kept.full-rejects": "the stub keeps values in memory, which is never full",
  "handoff.full-throws": "the stub keeps values in memory, which is never full",
  "prefs.changed-elsewhere": "the stub is one window, so no other window can write",
  "handoff.changed-elsewhere": "the stub is one window, so no other window can write",
  "files.open-starts-picker": "the stub has no file dialog to start",
  "files.save-starts-download": "the stub saves nothing: it resolves unavailable (no-route)",
  "files.save-png-bytes": "the stub saves nothing: it resolves unavailable (no-route)",
  "files.save-blocked": "the stub always says no-route, not blocked",
  "files.save-handle": "the stub has no place to remember",
  "files.save-png-no-handle": "the stub saves nothing: it resolves unavailable (no-route)",
  "files.save-overlap": "the stub saves nothing: it resolves unavailable (no-route)",
  "files.arrivals": "no host hands the stub a dropped file",
  "files.held-take": "no host hands the stub a file opened before the page loaded",
  "birdseye.open-window-sync": "the stub opens no window: openWindow() is always false",
  "birdseye.handoff-read": "the stub opens no window to read the hand-over slot",
  "clipboard.write-sync": "the stub has no clipboard: writeText() always rejects",
  "startup.initial-clear": "no host gives the stub a link to start with",
  "startup.pending-survives": "no host gives the stub a link to start with",
  "startup.arrive": "no host hands the stub a link while it runs",
  "startup.arrive-held": "no host hands the stub a link while it runs",
  "startup.single-handler": "no host hands the stub a link while it runs",
  "links.external-sync": "the stub opens no outside link: openExternal() is always false",
  "full-screen.enter-sync": "the stub has no window to make full screen: enter() always resolves false",
  "app.online-change": "the stub is always online and no host changes that",
};
/** The ids of the checks the desktop rig runs. */
export const DESKTOP_CHECKS = (id: string): boolean => !(id in DESKTOP_SKIPPED);

export function desktopRig(name = "desktop stub"): ContractRig {
  const base = memoryRig(name);
  let current: Platform = createDesktopStub();
  // Members that always call the current stub, so reset() can start the next check with a new one.
  const platform: Platform = {
    app: { version: current.app.version, target: current.app.target, online: () => current.app.online(), onOnlineChange: (h) => current.app.onOnlineChange(h) },
    prefs: { get: (k) => current.prefs.get(k), set: (k, v) => current.prefs.set(k, v), remove: (k) => current.prefs.remove(k), onChangedElsewhere: (h) => current.prefs.onChangedElsewhere(h) },
    autosave: { get key() { return current.autosave.key; }, read: () => current.autosave.read(), write: (t) => current.autosave.write(t) },
    autosaveMark: { get key() { return current.autosaveMark.key; }, read: () => current.autosaveMark.read(), write: (t) => current.autosaveMark.write(t) },
    keptMaps: { list: () => current.keptMaps.list(), get: (id) => current.keptMaps.get(id), put: (d, r) => current.keptMaps.put(d, r), remove: (id, r) => current.keptMaps.remove(id, r) },
    files: { open: () => current.files.open(), save: (r) => current.files.save(r), watchArrivals: (w) => current.files.watchArrivals(w), takeHeld: () => current.files.takeHeld() },
    birdseye: {
      handoff: { get key() { return current.birdseye.handoff.key; }, read: () => current.birdseye.handoff.read(), write: (t) => current.birdseye.handoff.write(t), onChangedElsewhere: (h) => current.birdseye.handoff.onChangedElsewhere(h) },
      canOpenViewer: () => current.birdseye.canOpenViewer(), openWindow: (a, n) => current.birdseye.openWindow(a, n),
    },
    clipboard: { writeText: (t) => current.clipboard.writeText(t) },
    share: { base: () => current.share.base() },
    startupLink: {
      initial: () => current.startupLink.initial(), clear: () => current.startupLink.clear(), pending: () => current.startupLink.pending(),
      take: () => current.startupLink.take(), onArrive: (h) => current.startupLink.onArrive(h),
    },
    links: { openExternal: (u) => current.links.openExternal(u) },
    pointerLock: { get supported() { return current.pointerLock.supported; } },
    fullScreen: { enter: (id) => current.fullScreen.enter(id), leave: () => current.fullScreen.leave(), onChange: (h) => current.fullScreen.onChange(h) },
  };
  return { ...base, name, platform, remembersPlaces: false, fillsUp: false, reset() { base.reset(); current = createDesktopStub(); } };
}
