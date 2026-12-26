// The web adapter's files part (stage R1.7, L2): Open, Save, the PNG export and drag and drop, with today's code moved here from
// src/editor/io.ts and src/birdseye/ (the editor's IO section, the Bird's-eye page's own Open and drop, and its handout photo).
// src/platform/types.ts (MapFiles) says what each call promises; the rules this file keeps are:
// - The picker and the download start before open() and save() return, with no await first. Browsers refuse a file picker, and some
//   refuse a download, that starts after the click's activation has run out.
// - save() and open() never reject. A failure is a value: unavailable (with the reason that picks the editor's dialog) or null.
// - The hosted viewer's download route (window.claude.use("downloads")) stays in here, dormant outside a hosted viewer. It is looked up
//   the first time the page touches the files part (the editor does it when it starts watching for dropped files), as the editor's own
//   start-up did before, so the first Save click finds the route already resolved.
// - A browser download always asks the person or always saves to the Downloads folder, so this adapter remembers no place: it gives no
//   handle, and it ignores handle and saveAs.
// - takeHeld() gives null. "Open with" before the page has loaded is a desktop idea; nothing on the web can hold a file for start().
// - Nothing here touches the document at import. Each call reaches window, document and URL inside the call, so a page without a
//   document (a Vitest run without a stand-in) still imports this file.
import type { FileArrivals, MapFiles, OpenedFile, SaveOutcome, SaveRequest, Unsubscribe } from "./types";

/** The hosted viewer's download route (window.claude.use("downloads")). Only the part this file calls. */
interface HostDownloads { save(file: { filename: string; data: Blob | string }): Promise<unknown> }
interface HostBridge { use?(capability: "downloads"): HostDownloads | null | Promise<HostDownloads | null> }
/** What a picked or dropped file must give: a name and its text. A real File does. */
interface FileLike { name: string; text(): Promise<string> }

/** How long the first Save waits for the hosted viewer to answer, in milliseconds (the editor's own figure, moved). */
const HOST_WAIT = 1500;
/** How long a download's object address lives, in milliseconds. */
const REVOKE_AFTER = 2000;
/** The page's own hidden file input, if it has one: the editor's #fileInput and the Bird's-eye page's #file are both hidden. */
const INPUT_SELECTOR = "input[type=\"file\"][hidden]";

/**
 * Reads a real file with FileReader.readAsText, as the editor always did: it honours a UTF-16 byte order mark, where File.text() always
 * decodes UTF-8 (a UTF-16 map then fails to load in Firefox and WebKit). A stand-in without FileReader (the contract rigs) uses text().
 */
const read = (file: FileLike): Promise<OpenedFile> => {
  const failed = (): OpenedFile => ({ name: file.name, failed: true });
  if (typeof FileReader !== "undefined" && typeof Blob !== "undefined" && file instanceof Blob) {
    return new Promise<OpenedFile>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, text: String(reader.result) });
      reader.onerror = () => resolve(failed());
      reader.readAsText(file);
    });
  }
  return file.text().then((text): OpenedFile => ({ name: file.name, text }), failed);
};

/**
 * A fresh files part with its own state (the hosted route, the open picker, the watcher). The app uses the one made at the bottom of this
 * file; the contract tests make one per rig so each check starts clean.
 */
export function createWebFiles(): MapFiles {
  let hostDownloads: HostDownloads | null = null, hosted = false, hostPromise: Promise<HostDownloads | null> | null = null;
  let picking: { settle(file: OpenedFile | null): void } | null = null;
  let watching: { watcher: FileArrivals; stop(): void } | null = null;
  const wired = new WeakSet<object>();

  /** Hosted viewer: resolve its download route once, ahead of the first Save click when possible. */
  function probeHost(): void {
    const claude = typeof window === "undefined" ? undefined : (window as unknown as { claude?: HostBridge }).claude;
    if (!hostPromise && claude && typeof claude.use === "function") {
      hosted = true;
      hostPromise = Promise.resolve(claude.use("downloads")).then((ns) => { hostDownloads = ns || null; return hostDownloads; }).catch(() => null);
    }
  }

  /** A file that arrived without an open() waiting for it (a drop, or a file set on the input by an assistive tool or a test driver). */
  function deliver(file: OpenedFile, others?: OpenedFile[]): void { if (watching) watching.watcher.arrive(file, others); }

  /** The page's hidden file input, with this adapter's listeners on it. With create, a page that has none gets one. */
  function fileInput(create: boolean): HTMLInputElement | null {
    let input = document.querySelector<HTMLInputElement>(INPUT_SELECTOR);
    if (!input) {
      if (!create) return null;
      input = document.createElement("input");
      input.type = "file"; input.accept = ".json,application/json"; input.hidden = true;
      document.body.append(input);
    }
    if (!wired.has(input)) {
      wired.add(input);
      const el = input;
      el.addEventListener("change", () => {
        const picked = el.files && el.files[0], waiting = picking;
        picking = null;
        if (!picked) { if (waiting) waiting.settle(null); return; }
        read(picked).then((file) => { if (waiting) waiting.settle(file); else deliver(file); });
      });
      // The cancel event is how a browser says the person closed the picker. A browser without it leaves open() waiting until the next open().
      el.addEventListener("cancel", () => { const waiting = picking; picking = null; if (waiting) waiting.settle(null); });
    }
    return input;
  }

  /** Save through the hosted viewer. Resolves; never rejects. */
  async function hostSave(req: SaveRequest): Promise<SaveOutcome> {
    try {
      if (!hostDownloads) await Promise.race([hostPromise, new Promise((r) => setTimeout(r, HOST_WAIT))]);
      if (!hostDownloads) return { status: "unavailable", reason: "no-route" };
      const data = typeof req.data === "string" ? req.data : new Blob([req.data as BlobPart], { type: req.mime });
      try { await hostDownloads.save({ filename: req.suggestedName, data }); return { status: "saved" }; } catch (err) {
        return err && (err as { code?: string }).code === "declined" ? { status: "cancelled" } : { status: "unavailable", reason: "host-failed" };
      }
    } catch (e) { return { status: "unavailable", reason: "host-failed" }; }
  }

  /** Save as a normal browser download: an object address, a link with a download name, a click. */
  function downloadSave(req: SaveRequest): SaveOutcome {
    try {
      const url = URL.createObjectURL(new Blob([req.data as BlobPart], { type: req.mime })), a = document.createElement("a");
      a.href = url; a.download = req.suggestedName; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER);
      return { status: "saved" };
    } catch (e) { return { status: "unavailable", reason: "blocked" }; }
  }

  return {
    open() {
      if (picking) picking.settle(null); // a newer picker replaces one that never reported a cancel
      return new Promise<OpenedFile | null>((resolve) => {
        let done = false;
        const mine = { settle(file: OpenedFile | null) { if (done) return; done = true; if (picking === mine) picking = null; resolve(file); } };
        try {
          const input = fileInput(true)!;
          picking = mine;
          input.value = ""; // choosing the same file again must still give a change event
          input.click();
        } catch (e) { mine.settle(null); }
      });
    },
    save(request) {
      probeHost();
      return hosted ? hostSave(request) : Promise.resolve(downloadSave(request));
    },
    watchArrivals(watcher) {
      probeHost();
      fileInput(false); // a file set on the page's own input without a click still arrives
      if (watching) watching.stop();
      const zone: EventTarget = document.getElementById(watcher.dropZone) || window; // an id the page does not have means the whole window
      const stops: (() => void)[] = [];
      const on = (type: string, fn: (ev: Event) => void) => { zone.addEventListener(type, fn); stops.push(() => zone.removeEventListener(type, fn)); };
      let at: EventTarget | null = null, shown = false;
      const show = (over: boolean) => { if (over !== shown) { shown = over; if (watcher.hover) watcher.hover(over); } };
      // A drag of text or a link has types without "Files". It is no file to open, and a text field in the zone takes dragged text as it always did.
      const noFiles = (ev: Event) => { const types = (ev as DragEvent).dataTransfer?.types; return !!types && ![...types].includes("Files"); };
      const forField = (ev: Event) => noFiles(ev) && !!(ev.target as Element | null)?.closest?.("input, textarea");
      const closed = () => !!watcher.closed && watcher.closed();
      on("dragenter", (ev) => { if (noFiles(ev)) return; ev.preventDefault(); at = ev.target; show(!closed()); });
      on("dragover", (ev) => { // a browser only allows a drop when dragover and drop are both cancelled, and opens the file itself when neither is
        if (forField(ev)) return;
        ev.preventDefault();
        if (noFiles(ev)) return;
        show(!closed()); // a dialog may open or close during the drag
        const dt = (ev as DragEvent).dataTransfer;
        if (closed() && dt) dt.dropEffect = "none"; // the pointer says no, and most browsers then send no drop
      });
      // A drag enters the next part of the page before it leaves the last one, so it is gone when it leaves the part it entered last. Counting both goes wrong when a part, such as a message, goes away under the drag.
      on("dragleave", (ev) => { if (!noFiles(ev) && ev.target === at) show(false); });
      on("drop", (ev) => {
        if (forField(ev)) return;
        ev.preventDefault(); show(false);
        if (closed()) return;
        const all = [...((ev as DragEvent).dataTransfer?.files || [])], json = all.filter((f) => /\.json(\.txt| ?\(\d+\))?$/i.test(f.name)); // also "keep.json.txt" and "keep.json (1)", as mail programs and browsers name them, but no "keep.json.bak"
        const wanted = all.length > 1 && json.length ? json : all.slice(0, 1); // a folder of pictures is not read as text
        if (wanted.length) Promise.all(wanted.map(read)).then(([first, ...others]) => deliver(first, others));
      });
      const mine = { watcher, stop: () => { for (const s of stops) s(); } };
      watching = mine;
      let live = true;
      const unsubscribe: Unsubscribe = () => { if (live) { live = false; if (watching === mine) { mine.stop(); watching = null; } } };
      return unsubscribe;
    },
    takeHeld: () => null,
  };
}

export const webFiles: MapFiles = createWebFiles();
