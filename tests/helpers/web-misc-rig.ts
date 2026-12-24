// The hosts of the web adapter's links and window parts (src/platform/web-links.ts and web-misc.ts), for L3 of stage R1.7. tests/helpers/web-rig.ts
// wraps them, with the storage and files hosts, in one contract rig. Each host answers the way a browser does when the adapter touches it:
// window.open opens a window (or is refused, as a pop-up blocker does), navigator.clipboard.writeText writes (or is refused), the address bar
// holds a fragment that can arrive with a hashchange, and navigator.onLine can be flipped with its online and offline events. Every host call
// is recorded in the rig's list at the moment it is made, so a check can tell a call that started before the method returned from one that
// started after an await.
//   nodeMiscHost()  stand-ins on the stand-in window of nodeHost() (web-storage-rig.ts), for Vitest. The window it opens shares that window's localStorage.
//   pageMiscHost()  the page's real window, with window.open, navigator.clipboard and navigator.onLine replaced by spies, for the browser run
//                   (e2e/editor-platform-contract.cjs) in Chromium, Firefox and WebKit. A window the adapter opens for the Bird's-eye viewer is a REAL
//                   same-origin window (about:blank, which takes the opener's origin), so the hand-over slot is read across two real windows. An outside
//                   link opens no window: a tab on a real site is not wanted in a test, so its spy answers with a stand-in.
import type { HostCall } from "../platform-contract";

type MiscRefusal = "open-window" | "clipboard-write" | "external-link" | "full-screen";

export interface WebMiscHost {
  /** Called before every check: nothing refused, online, the address bar without a fragment, the window the last check opened closed. */
  reset(): void;
  /** While true, the host refuses that kind of call: a pop-up blocker, a denied clipboard, a refused outside tab. */
  setRefused(kind: MiscRefusal, on: boolean): void;
  /** Flip navigator.onLine and fire the matching "online" or "offline" event. */
  setOnline(on: boolean): void;
  /** Put a fragment on the address bar as the page was opened with it: no hashchange fires. "" takes it off. */
  setAddressHash(raw: string): void;
  /** A link pasted into the open tab: the address bar's fragment changes and hashchange fires. Resolves once the page could have heard. */
  arriveHash(raw: string): Promise<void>;
  /** The person ends full screen (the Escape key), and fullscreenchange fires. */
  endFullScreen(): Promise<void>;
  /** What the window that openWindow() last opened reads from its own localStorage under key, or null (also when no window was opened). */
  readInOpenedWindow(key: string): string | null;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** The part of a host the Node and page hosts share: the refusals, the online state, and what each spy records. */
function behaviour(calls: HostCall[]) {
  const refused = new Set<MiscRefusal>();
  let online = true;
  return {
    refused, get online() { return online; }, set online(v: boolean) { online = v; },
    reset() { refused.clear(); online = true; },
    /** window.open was called. Returns whether it is allowed. An outside link is the call with the name "_blank". */
    opened(url: string, name: string): boolean {
      const kind: MiscRefusal = name === "_blank" ? "external-link" : "open-window";
      if (refused.has(kind)) return false;
      calls.push({ kind, detail: kind === "external-link" ? url : name + " " + url });
      return true;
    },
    /** requestFullscreen was called and allowed. */
    asked(id: string) { calls.push({ kind: "full-screen", detail: id }); },
    /** navigator.clipboard.writeText was called. */
    wrote(text: string): Promise<void> {
      if (refused.has("clipboard-write")) return Promise.reject(new Error("The clipboard refused the write."));
      calls.push({ kind: "clipboard-write", detail: text });
      return Promise.resolve();
    },
  };
}

/** Full screen on a document, whose own calls would need a real click: an element's requestFullscreen, exitFullscreen, fullscreenElement and the
    fullscreenchange event. b() is the host made last. Nothing really becomes full screen. */
function fullScreenSpies(b: () => ReturnType<typeof behaviour> | null, fire: () => void) {
  let on: unknown = null;
  const set = (el: unknown) => { if (el !== on) { on = el; fire(); } };
  return {
    get element() { return on; },
    request(el: { id: string }): Promise<void> {
      if (!b() || b()!.refused.has("full-screen")) return Promise.reject(new TypeError("Permissions check failed"));
      b()!.asked(el.id); set(el);
      return Promise.resolve();
    },
    exit(): Promise<void> { set(null); return Promise.resolve(); },
    clear() { on = null; },
  };
}

/* ---------------------------------------------------------------- Node: stand-ins */

interface StandInWindow { localStorage: unknown; opener: unknown; closed: boolean; close(): void }

/** Stand-ins for location, history, navigator and window.open on the stand-in window of nodeHost(). */
export function nodeMiscHost(host: { win: Record<string, unknown>; dispatch(type: string, ev?: Record<string, unknown>): void }, calls: HostCall[]): WebMiscHost {
  const b = behaviour(calls);
  const win = host.win;
  let hash = "", last: StandInWindow | null = null;
  const location = {
    get hash() { return hash; },
    set hash(v: string) { const next = v === "" || v === "#" ? "" : v.startsWith("#") ? v : "#" + v; if (next !== hash) { hash = next; queueMicrotask(() => host.dispatch("hashchange")); } },
    pathname: "/ttrpg-five-foot-step/", search: "", protocol: "https:", origin: "https://projects.example",
  };
  win.location = location;
  win.history = { replaceState(_state: unknown, _title: string, url: string) { const i = String(url).indexOf("#"); hash = i < 0 ? "" : String(url).slice(i); } };
  win.navigator = { get onLine() { return b.online; }, clipboard: { writeText: (t: string) => b.wrote(t) } };
  win.open = (url: string, name: string): StandInWindow | null => {
    if (!b.opened(String(url), String(name))) return null;
    const w: StandInWindow = { localStorage: win.localStorage, opener: win, closed: false, close() { w.closed = true; } };
    if (name !== "_blank") last = w;
    return w;
  };
  // The stand-in document of nodeFilesHost() (web-files-rig.ts), when there is one, learns full screen.
  const heard = new Set<() => void>(), doc = (globalThis as unknown as { document?: Record<string, unknown> }).document;
  const full = fullScreenSpies(() => b, () => { for (const fn of [...heard]) fn(); });
  if (doc) {
    const find = doc.getElementById as (id: string) => Record<string, unknown> | null;
    doc.getElementById = (id: string) => { const el = find(id); if (el) el.requestFullscreen = () => full.request(el as { id: string }); return el; };
    Object.defineProperty(doc, "fullscreenElement", { configurable: true, get: () => full.element });
    doc.exitFullscreen = () => full.exit();
    doc.addEventListener = (type: string, fn: () => void) => { if (type === "fullscreenchange") heard.add(fn); };
    doc.removeEventListener = (_type: string, fn: () => void) => { heard.delete(fn); };
  }
  return {
    reset() { b.reset(); hash = ""; last = null; full.clear(); heard.clear(); },
    async endFullScreen() { await full.exit(); await tick(); },
    setRefused(kind, on) { if (on) b.refused.add(kind); else b.refused.delete(kind); },
    setOnline(on) { b.online = on; host.dispatch(on ? "online" : "offline"); },
    setAddressHash(raw) { hash = raw === "#" ? "" : raw; },
    async arriveHash(raw) { location.hash = raw; await tick(); await tick(); },
    readInOpenedWindow(key) { return last ? (last.localStorage as { getItem(k: string): string | null }).getItem(key) : null; },
  };
}

/* ---------------------------------------------------------------- the page: the real window, wrapped */

interface PageState { b: ReturnType<typeof behaviour> | null; wrapped?: boolean; last: Window | null; full?: ReturnType<typeof fullScreenSpies> }
const pageState = (): PageState => ((globalThis as unknown as { __ffsMiscRig?: PageState }).__ffsMiscRig ??= { b: null, last: null });

/** The page's own window. window.open, navigator.clipboard and navigator.onLine are replaced once, and answer the host made last. */
export function pageMiscHost(calls: HostCall[]): WebMiscHost {
  const b = behaviour(calls), st = pageState();
  st.b = b;
  if (!st.wrapped) {
    st.wrapped = true;
    const realOpen = window.open.bind(window);
    window.open = function (url?: string | URL, name?: string) {
      if (!st.b) return realOpen(url, name);
      const target = String(name);
      if (!st.b.opened(String(url), target)) return null;
      if (target === "_blank") return { opener: window, closed: false, close() {} } as unknown as Window;
      const popup = realOpen("about:blank", target); // a real window of this origin: it has its own localStorage object, shared with this page's
      if (popup) st.last = popup;
      return popup;
    } as typeof window.open;
    const full = st.full = fullScreenSpies(() => st.b, () => document.dispatchEvent(new Event("fullscreenchange")));
    Element.prototype.requestFullscreen = function () { return full.request(this); };
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => full.element });
    document.exitFullscreen = () => full.exit();
    const clip = { writeText: (t: string) => (st.b ? st.b.wrote(t) : Promise.resolve()) };
    Object.defineProperty(navigator, "clipboard", { configurable: true, get: () => clip });
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => (st.b ? st.b.online : true) });
  }
  const setHash = (raw: string) => window.history.replaceState(null, "", window.location.pathname + window.location.search + (raw === "#" ? "" : raw));
  return {
    async endFullScreen() { await st.full!.exit(); await tick(); },
    reset() { b.reset(); st.full!.clear(); setHash(""); if (st.last) { try { st.last.close(); } catch (e) { /* already gone */ } st.last = null; } },
    setRefused(kind, on) { if (on) b.refused.add(kind); else b.refused.delete(kind); },
    setOnline(on) { b.online = on; window.dispatchEvent(new Event(on ? "online" : "offline")); },
    setAddressHash: setHash,
    async arriveHash(raw) {
      const heard = new Promise<void>((resolve) => {
        const done = () => { window.removeEventListener("hashchange", done); resolve(); };
        window.addEventListener("hashchange", done);
        setTimeout(done, 400); // a hash that did not change fires no event
      });
      window.location.hash = raw;
      await heard; await tick(); await tick();
    },
    readInOpenedWindow(key) { return st.last ? st.last.localStorage.getItem(key) : null; },
  };
}
