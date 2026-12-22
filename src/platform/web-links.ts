// The web adapter's links part (stage R1.7, L3): the start-up link (location.hash and hashchange), the share address, and outside links,
// with today's code moved here from src/editor/io.ts (clearLinkHash, the hash read at start, the hashchange listener) and src/editor/ui.ts
// (shareBase). src/platform/types.ts (StartupLinks, ShareAddress, OutsideLinks) says what each call promises; the rules this file keeps are:
// - Nothing here touches window at import. Each call reaches window inside the call, and the hashchange listener is added the first time
//   the page asks anything of the start-up link (the editor does it in start()), so a page without a window still imports this file.
// - Taking the hash off the address uses history.replaceState, which fires no hashchange; the fallback assigns location.hash. It never throws.
// - The link the app was opened with is read once, on the first call, and held as pending until take() gives it. clear() only takes it off
//   the address. A link that arrives later (hashchange) goes to the handler, or is held when there is none.
import type { OutsideLinks, ShareAddress, StartupLinks, Unsubscribe } from "./types";

/** The public site, where a share link points when this page is not served over http(s) or runs inside the hosted viewer. */
const PUBLIC_SITE = "https://projects.prisantlabs.com/ttrpg-five-foot-step/";

/** location.hash, with an empty fragment ("#") counted as none. Never throws. */
function addressHash(): string {
  try { const h = window.location.hash; return h && h !== "#" ? h : ""; } catch (e) { return ""; }
}

/** Take the fragment off the address bar so a reload does not open the link again. replaceState does not fire hashchange. Never throws. */
function clearAddress(): void {
  if (addressHash() === "") return;
  try { window.history.replaceState(null, "", window.location.pathname + window.location.search); } catch (e) {
    try { if (window.location.hash) window.location.hash = ""; } catch (e2) { /* a locked-down host: leave it */ }
  }
}

/**
 * A fresh start-up link part with its own state. The app uses the one made at the bottom of this file; the contract tests make one per rig
 * (and per start-up address) so each check starts clean. dispose() removes the hashchange listener.
 */
export function createWebStartupLink(): StartupLinks & { dispose(): void } {
  let started = false, onAddress = "", launch = "", pending: string | null = null, pendingFromLaunch = false;
  let handler: ((raw: string) => void) | null = null;

  function onHashChange() {
    const raw = addressHash();
    if (!raw) return;
    if (handler) handler(raw);
    else { pending = raw; pendingFromLaunch = false; }
  }
  /** The first call: read the link the app was opened with, and start listening for links pasted into the open tab. */
  function begin() {
    if (started) return;
    started = true;
    launch = addressHash();
    if (launch) { onAddress = launch; pending = launch; pendingFromLaunch = true; }
    window.addEventListener("hashchange", onHashChange);
  }
  function clear() { begin(); onAddress = ""; clearAddress(); }
  return {
    initial() { begin(); return onAddress; },
    clear,
    pending() { begin(); return pending; },
    take() { begin(); const raw = pending; pending = null; pendingFromLaunch = false; clear(); return raw; },
    onArrive(h): Unsubscribe {
      begin();
      handler = h; // one handler; a second replaces the first
      if (pending !== null && !pendingFromLaunch) {
        queueMicrotask(() => {
          if (handler !== h || pending === null || pendingFromLaunch) return; // replaced, or taken, in between
          const raw = pending; pending = null; h(raw);
        });
      }
      return () => { if (handler === h) handler = null; };
    },
    dispose() { if (started) { started = false; window.removeEventListener("hashchange", onHashChange); } handler = null; pending = null; },
  };
}

/** Where a link should point: this page when it is served over http(s) outside the hosted viewer, else the public site. */
export const webShare: ShareAddress = {
  base() {
    if ((window as unknown as { claude?: unknown }).claude || !/^https?:$/.test(window.location.protocol)) return { url: PUBLIC_SITE, publicSite: true };
    return { url: window.location.origin + window.location.pathname, publicSite: false };
  },
};

/** Outside links: a new tab. The new tab is cut off from this page (opener cleared); a pop-up blocker's refusal gives false. */
export const webLinks: OutsideLinks = {
  openExternal(url) {
    if (!/^https?:\/\//i.test(url)) return false;
    try {
      const win = window.open(url, "_blank");
      if (!win) return false;
      try { win.opener = null; } catch (e) { /* a window that cannot be cut off is still open */ }
      return true;
    } catch (e) { return false; }
  },
};

export const webStartupLink = createWebStartupLink();
