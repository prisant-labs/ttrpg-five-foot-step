// The hosts of the web adapter's files part (src/platform/web-files.ts), for L2 of stage R1.7. Each host gives the adapter a document, and
// answers the way a browser does when the adapter touches it: a click on the hidden file input starts a "picker" (and a moment later the
// person picks the file the check chose, or cancels), a click on a download link starts a download, URL.createObjectURL can be made to throw
// (a browser that blocks downloads), and a file can be dropped on the page's drop zone. Every host call is recorded in the rig's list at the
// moment it is made, so a check can tell a download that started before save() returned from one that started after an await.
//   nodeFilesHost()  stand-ins for the document, its elements and URL.createObjectURL, for Vitest.
//   pageFilesHost()  the page's real document, with HTMLInputElement.prototype.click, HTMLAnchorElement.prototype.click and
//                    URL.createObjectURL wrapped, for the browser run (e2e/editor-platform-contract.cjs) in Chromium, Firefox and WebKit.
// A "file" that is picked or dropped is a stand-in with a name and a text() that resolves at once, so a check can wait one task for it.
import type { HostCall } from "../platform-contract";

/** The checks the web adapter's files part cannot run: the two held-file checks. A file held for start() is a desktop idea ("Open with" before
    the page has loaded): on the web takeHeld() always gives null, and nothing can arrive while no watcher exists. files.arrivals ends with a
    held file too. tests/platform-contract.test.ts tests the web part's drop watcher (delivery, replacement, unsubscribe) on its own. */
export const FILES_CHECKS = (id: string): boolean => /^files\./.test(id) && id !== "files.arrivals" && id !== "files.held-take";

export interface WebFilesHost {
  /** Called before every check: no pending pick, nothing refused, and the page as it was before the adapter touched it. */
  reset(): void;
  /** While true, URL.createObjectURL throws: the browser blocks the download. */
  setRefused(on: boolean): void;
  /** What the next picker gives: a file, or null for a cancel. */
  setNextPick(file: { name: string; text: string } | null): void;
  /** Drop a file on the drop zone ("stage"), as a drag from the desktop does: dragenter, dragover, drop. Resolves once it could have been delivered. */
  drop(file: { name: string; text: string }): Promise<void>;
}

interface FileLike { name: string; text(): Promise<string> }
const fileLike = (f: { name: string; text: string }): FileLike => ({ name: f.name, text: () => Promise.resolve(f.text) });
const tick = () => new Promise<void>((r) => setTimeout(r, 0));

/** The part of a host the Node and page hosts share: what the picker answers, and what a download or picker click records. */
function behaviour(calls: HostCall[]) {
  let nextPick: { name: string; text: string } | null = null;
  let refused = false;
  return {
    get refused() { return refused; },
    setRefused(on: boolean) { refused = on; },
    setNextPick(f: { name: string; text: string } | null) { nextPick = f; },
    reset() { nextPick = null; refused = false; },
    /** The adapter clicked a download link: the host asks the person (a browser always asks, or always saves to its folder) and writes the file. */
    downloaded(name: string) { calls.push({ kind: "save-prompt", detail: name }); calls.push({ kind: "download", detail: name }); },
    /** The adapter clicked the file input: the picker opens, and a moment later the person chooses. */
    picker(answer: (file: FileLike | null) => void) {
      calls.push({ kind: "file-picker", detail: "" });
      const pick = nextPick; nextPick = null;
      setTimeout(() => answer(pick ? fileLike(pick) : null), 0);
    },
  };
}

/* ---------------------------------------------------------------- Node: stand-ins */

interface StandIn {
  tagName: string; id: string; type: string; hidden: boolean; accept: string; value: string; href: string; download: string; files: FileLike[] | null;
  addEventListener(type: string, fn: (ev: unknown) => void): void;
  removeEventListener(type: string, fn: (ev: unknown) => void): void;
  dispatch(type: string, ev?: Record<string, unknown>): void;
  append(child: StandIn): void; remove(): void; click(): void;
}

/** A stand-in document, with a stand-in URL.createObjectURL. install() puts them on globalThis; uninstall() takes them off. */
export function nodeFilesHost(calls: HostCall[]): WebFilesHost & { install(): void; uninstall(): void } {
  const b = behaviour(calls);
  let stage: StandIn, body: StandIn & { children: StandIn[] };
  let input: StandIn | null = null;
  // The first host to be made keeps the browser's own URL.createObjectURL, so hosts made one after another do not wrap each other.
  const slot = URL as unknown as { __ffsReal?: typeof URL.createObjectURL };
  const realCreate = (slot.__ffsReal ??= URL.createObjectURL);
  function make(tag: string): StandIn {
    const listeners = new Map<string, Set<(ev: unknown) => void>>();
    const e: StandIn = {
      tagName: tag.toUpperCase(), id: "", type: "", hidden: false, accept: "", value: "", href: "", download: "", files: null,
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type)!.add(fn); },
      removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
      dispatch(type, ev) { for (const fn of [...(listeners.get(type) ?? [])]) fn({ type, preventDefault() {}, ...ev }); },
      append() {},
      remove() { const kids = body.children; const i = kids.indexOf(e); if (i >= 0) kids.splice(i, 1); },
      click() {
        if (e.tagName === "A" && e.download) b.downloaded(e.download);
        else if (e.tagName === "INPUT" && e.type === "file") {
          b.picker((file) => {
            e.files = file ? [file] : null;
            e.dispatch(file ? "change" : "cancel");
          });
        }
      },
    };
    return e;
  }
  const fresh = () => {
    stage = make("div"); stage.id = "stage";
    body = Object.assign(make("body"), { children: [] as StandIn[] });
    body.append = (child) => { body.children.push(child); if (child.tagName === "INPUT") input = child; };
    input = null;
  };
  fresh();
  const doc = {
    get body() { return body; },
    getElementById: (id: string) => (id === "stage" ? stage : null),
    querySelector: (sel: string) => (sel === "input[type=\"file\"][hidden]" && input && input.hidden && body.children.includes(input) ? input : null),
    createElement: (tag: string) => make(tag),
  };
  return {
    install() {
      (globalThis as { document?: unknown }).document = doc;
      URL.createObjectURL = (o: Blob | MediaSource) => { if (b.refused) throw new Error("The download was blocked."); return realCreate.call(URL, o); };
    },
    uninstall() { delete (globalThis as { document?: unknown }).document; URL.createObjectURL = realCreate; },
    reset() { b.reset(); fresh(); },
    setRefused: b.setRefused,
    setNextPick: b.setNextPick,
    async drop(file) {
      const dataTransfer = { files: [fileLike(file)] };
      stage.dispatch("dragenter", { dataTransfer }); stage.dispatch("dragover", { dataTransfer }); stage.dispatch("drop", { dataTransfer });
      await tick(); await tick();
    },
  };
}

/* ---------------------------------------------------------------- the page: the real document, wrapped */

interface PageState { b: ReturnType<typeof behaviour> | null; wrapped?: boolean }
const pageState = (): PageState => ((globalThis as unknown as { __ffsFilesRig?: PageState }).__ffsFilesRig ??= { b: null });
const FILE_INPUTS = "input[type=\"file\"]";

/** The page's own document and URL. HTMLInputElement.prototype.click, HTMLAnchorElement.prototype.click and URL.createObjectURL are wrapped once. */
export function pageFilesHost(calls: HostCall[]): WebFilesHost {
  const b = behaviour(calls), st = pageState();
  st.b = b;
  if (!st.wrapped) {
    st.wrapped = true;
    const inputClick = HTMLInputElement.prototype.click, anchorClick = HTMLAnchorElement.prototype.click, create = URL.createObjectURL;
    HTMLInputElement.prototype.click = function (this: HTMLInputElement) {
      if (this.type !== "file" || !st.b) return inputClick.call(this);
      const input = this;
      st.b.picker((file) => {
        Object.defineProperty(input, "files", { value: file ? [file] : [], configurable: true });
        input.dispatchEvent(new Event(file ? "change" : "cancel", { bubbles: true }));
      });
    };
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      if (!this.download || !st.b) return anchorClick.call(this);
      st.b.downloaded(this.download);
    };
    URL.createObjectURL = (o: Blob | MediaSource) => { if (st.b && st.b.refused) throw new Error("The download was blocked."); return create.call(URL, o); };
  }
  const zone = () => {
    let el = document.getElementById("stage");
    if (!el) { el = document.createElement("div"); el.id = "stage"; document.body.append(el); }
    return el;
  };
  return {
    reset() { b.reset(); document.querySelectorAll(FILE_INPUTS).forEach((e) => e.remove()); },
    setRefused: b.setRefused,
    setNextPick: b.setNextPick,
    async drop(file) {
      const el = zone(), dataTransfer = { files: [fileLike(file)] };
      for (const type of ["dragenter", "dragover", "drop"]) {
        const ev = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(ev, "dataTransfer", { value: dataTransfer });
        el.dispatchEvent(ev);
      }
      await tick(); await tick();
    },
  };
}
