import { SETTING_BY_ID, migrate } from "../core/model";
import { Generators } from "../core/generators";
import { Render2D } from "./render2d";
import { Keeper, PATIENCE_MS, changedWords } from "./earlier-maps";
import type { GridMap, Level, SampleMap } from "../core/types";

/* ======================================================================
   SECTION: HOME
   The DM's maps as pictures, newest first, with New map, Open a file and
   the sample maps beside them. The rules about which maps are kept are in
   earlier-maps.ts. Nothing here replaces the open map by itself: every way
   to open something is handed in by UI, which asks first when the open map
   is not safe. The pictures are drawn one at a time, and only for the
   cards in view, so a long list opens at once.
   ====================================================================== */

/** What Home borrows from UI, which owns dialogs and notices, and the ways to open a map. */
interface HomeKit {
  h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Record<string, unknown> | null, ...kids: unknown[]): HTMLElementTagNameMap[K];
  openModal(content: unknown[], onClose?: (() => void) | null, extraClass?: string): void;
  closeModal(): boolean;
  /** onNo runs when the DM says no, by any route. */
  confirmBox(title: string, message: string, yes: string, onYes: () => void, loses?: boolean, onNo?: () => void): void;
  toast(message: string, kind?: "error" | "warn"): void;
  /** Open a kept map in the editor. */
  openMap(id: string): Promise<void>;
  openSample(sample: SampleMap): void;
  newMap(): void;
  pickFile(): void;
}
/** back: reopen the dialog this one was opened from, unless a map was opened or another dialog is up. focus: the place in the list to put the keyboard on
    again, on that card's Remove button or on its picture. */
interface HomeOptions { back?: () => void; focus?: { at: number; remove: boolean } }

const PICTURE = { w: 440, h: 248 };
/** Keep the last two words of a text on one line, so that no line ends up with one word. Firefox has no text-wrap: pretty.
    most: the letters that fit on a line of a narrow card. Two longer words may part. */
const tie = (text: string, most = 99) => text.replace(/(\S+) (\S+)$/, (both, a, b) => (both.length > most ? both : a + "\u00a0" + b));

/** The level a picture shows: the first one with any floor. */
const shownLevel = (map: GridMap): Level => map.levels.find((L) => L.cells.some((row) => row.some(Boolean))) || map.levels[0];
/** Draw the map's floor area to fill the picture, with one cell of margin. */
function drawPicture(cv: HTMLCanvasElement, map: GridMap, styleId: string) {
  const L = shownLevel(map);
  let x0 = L.width, y0 = L.height, x1 = -1, y1 = -1;
  L.cells.forEach((row, y) => row.forEach((c, x) => { if (c) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }));
  if (x1 < 0) { x0 = y0 = 0; x1 = L.width - 1; y1 = L.height - 1; }
  const w = x1 - x0 + 3, h = y1 - y0 + 3, z = Math.min(PICTURE.w / w, PICTURE.h / h, 40);
  cv.width = PICTURE.w; cv.height = PICTURE.h;
  Render2D.draw(cv.getContext("2d")!, cv.width, cv.height, { map, level: L, pxPerCell: z, originX: (cv.width - w * z) / 2 - (x0 - 1) * z, originY: (cv.height - h * z) / 2 - (y0 - 1) * z, dpr: 2, styleId, showGrid: z >= 7, overlay: {} });
}

function openHome(kit: HomeKit, styleId: string, o: HomeOptions = {}): void {
  const { h } = kit;
  let back = o.back; // every way out goes back, except a click on the map that is already open and Open a file
  const leave = () => { back = undefined; kit.closeModal(); };

  /** The cards with no picture yet, in the order to draw them. */
  let waiting: { card: HTMLElement; draw: () => void | Promise<void> }[] = [];
  let drawing = false;
  /** Draw the first card in view that has no picture yet, then look again. It stops when Home closes. */
  async function drawNext() {
    if (drawing || !grid.isConnected) return;
    const seen = grid.closest(".modal")!.getBoundingClientRect();
    const next = waiting.find(({ card }) => { const r = card.getBoundingClientRect(); return r.bottom > seen.top - 100 && r.top < seen.bottom + 100; });
    if (!next) return;
    drawing = true;
    waiting = waiting.filter((x) => x !== next);
    try { await next.draw(); } finally { drawing = false; }
    setTimeout(() => void drawNext(), 0); // let a click or a scroll in between two pictures
  }
  /** A card that was clicked says so in its last line when its map cannot open at once. The next click, or Home closing, ends that. */
  let waits = () => {};
  function wait(line: HTMLElement, text: string) {
    waits();
    const was = line.textContent, timer = setTimeout(() => { line.textContent = text; }, 250);
    waits = () => { clearTimeout(timer); line.textContent = was; };
  }
  /** One picture card: a button with the picture, the name and a line or two of small text. */
  function pictureCard(name: string, title: string, small: HTMLElement[], onclick: () => void) {
    const cv = h("canvas", { width: 1, height: 1, "aria-hidden": "true" });
    return { cv, pick: h("button", { type: "button", class: "kept-open", title, onclick }, cv, h("strong", { text: name }), small) };
  }
  const heading = (text: string, ...more: unknown[]) => h("div", { class: "home-row" }, h("h2", { class: "set-panel-head" }, text, more[0]), more[1]);

  const count = h("small"), about = h("p"), grid = h("div", { class: "kept-grid" });
  const samples = h("div", { class: "home-samples" }, Generators.SAMPLES.map((s) => {
    const small = h("small", { text: tie(s.blurb) });
    const { cv, pick } = pictureCard(tie(s.name), "Open " + s.name, [small], () => { wait(small, "Keeping your map\u00a0first…"); kit.openSample(s); });
    const card = h("div", { class: "sample-card", "data-sample": s.id }, pick);
    waiting.push({ card, draw: () => drawPicture(cv, Generators.sample(s.id), styleId) });
    return card;
  }));
  const start = h("button", { class: "btn primary", type: "button", id: "home-new", text: "New map", title: "Pick a setting and start a new map", "data-autofocus": true, onclick: () => kit.newMap() });
  /** The line under Your maps. It may only promise what is true, and with no maps it says where they will be. known: the browser has said which maps it has. */
  function tell(some: boolean, known: boolean) {
    const trouble = Keeper.failing(), full = trouble === "full";
    about.textContent = tie(!known ? "Looking for your maps…" : !trouble ? (some ? "This browser keeps the maps you work on, newest first. Click one to open it. To use a map on another computer, save it to a file." : "The maps you work on will appear here as pictures, newest first.")
      : (full ? "This browser's storage is full, so it cannot keep any more maps. " : "This browser is blocking storage, so it is not keeping your maps. ")
        + (!some ? "Save each map you make to a file." : full ? "Remove the ones you no longer need. To keep one, open it and save it to a file first." : "Open each map you need and save it to a file."));
    about.classList.toggle("warn", known && !!trouble);
    grid.closest(".modal")?.classList.toggle("empty", !some);
  }
  kit.openModal([
    h("div", { class: "home-row" }, h("h1", { text: "Home" }), h("div", { class: "home-acts" }, start,
      h("button", { class: "btn", type: "button", id: "home-file", text: "Open a file", title: "Open a saved map, a .battlemap.json file, or add the prebuilts from a .prebuilts.json file", onclick: () => { leave(); kit.pickFile(); } }))),
    h("div", { class: "home-body" },
      h("section", { "aria-label": "Your maps" },
        heading("Your maps", count, h("button", { class: "btn small home-jump", type: "button", text: "Sample maps", title: "Go down to the sample maps", onclick: () => { samples.parentElement!.scrollIntoView(); samples.querySelector("button")!.focus({ preventScroll: true }); } })),
        about, grid),
      h("section", { "aria-label": "Sample maps" }, heading("Sample maps"), samples)),
    h("div", { class: "foot" }, h("button", { class: "btn", type: "button", text: back ? "Back" : "Close", onclick: () => { kit.closeModal(); } })),
  ], () => { if (back) setTimeout(back, 0); }, "home");
  const box = grid.closest(".modal");
  if (!box) return; // a dialog that is still drawing stays open, and this one did not open
  tell(Keeper.any(), false);
  box.addEventListener("scroll", () => void drawNext(), { passive: true, capture: true }); // capture: the lists inside it scroll, not the dialog
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => void drawNext()).observe(box);
  void drawNext();

  let opening = false;
  // A store that never answers would leave "Looking for your maps…" up for good. The answer is still waited for, and a late one takes over the line.
  const slow = setTimeout(() => {
    if (!grid.isConnected) return; // closed or drawn again: this line is not on the page
    about.textContent = tie("This browser is slow to answer, so no maps are listed yet: wait a little, or save your work to a file and reload the page.");
    about.classList.add("warn");
  }, PATIENCE_MS);
  void Keeper.list().then((maps) => {
    clearTimeout(slow);
    if (!grid.isConnected) return;
    tell(maps.length > 0, true);
    count.textContent = maps.length ? maps.length + (maps.length === 1 ? " map" : " maps") : "";
    const openId = Keeper.openId(), now = Date.now(), pictures: typeof waiting = [];
    grid.replaceChildren(...maps.map((m, at) => {
      const isOpen = m.id === openId, name = m.name || "Untitled map", setting = SETTING_BY_ID[m.settingId] ? SETTING_BY_ID[m.settingId].name : "Unknown setting";
      const when = m.unsaved && !isOpen ? (m.inSlot ? "Only in the autosave" : "Only until you close this page") : (m.untouched ? "Not edited, made " : "Changed ") + changedWords(m.changedAt, now);
      const small = h("small", { text: tie(when) });
      const { cv, pick } = pictureCard(tie(name, 16), isOpen ? "This is the map you have open" : "Open " + name, [h("span", { class: "kept-setting", text: tie(setting) }), small], async () => {
        if (isOpen) { leave(); return; }
        if (opening) return;
        opening = true; wait(small, "Opening…");
        try { await kit.openMap(m.id); } finally { opening = false; waits(); }
      });
      const last = isOpen ? h("span", { class: "kept-now", text: "Open now" }) : h("button", { type: "button", class: "btn small kept-remove", text: "Remove…", "aria-label": "Remove " + name, onclick: () => {
        const again = (remove: boolean) => openHome(kit, styleId, { back: o.back, focus: { at, remove } });
        kit.confirmBox(tie("Remove “" + name + "”?"), "This deletes the map from this browser, and it cannot be brought back. A file you saved it to is not touched. To keep a copy, choose Cancel, open the map and save it to a\u00a0file.", "Remove", () => {
          Keeper.remove(m.id).then((gone) => { kit.toast("Removed “" + name + "”." + (gone === "slot" ? " A stored copy may come back once this browser stops blocking storage." : "")); again(false); }, () => { kit.toast("This browser could not remove “" + name + "”. Try again, or reload the page.", "error"); again(true); });
        }, true, () => again(true));
      } });
      const card = h("div", { class: "kept-card" + (isOpen ? " on" : ""), "data-kept": m.id }, pick, last);
      pictures.push({ card, draw: async () => {
        try {
          const kept = await Keeper.read(m.id);
          if (kept && grid.isConnected) drawPicture(cv, migrate(JSON.parse(kept.doc)), styleId);
        } catch (e) { card.classList.add("bad"); small.textContent = tie("This version cannot open it"); }
      } });
      return card;
    }));
    waiting = pictures.concat(waiting); // the DM's own maps come before the samples
    const cards = [...grid.querySelectorAll<HTMLElement>(".kept-card")], at = cards[Math.min(o.focus ? o.focus.at : 0, cards.length - 1)]; // after a removal, the next card has its place
    if (at && (o.focus || document.activeElement === start || document.activeElement === document.body)) {
      const to = o.focus && o.focus.remove && at.querySelector<HTMLElement>(".kept-remove") || at.querySelector<HTMLElement>(".kept-open")!;
      to.focus({ preventScroll: true });
      if (o.focus) { at.scrollIntoView({ block: "nearest" }); to.scrollIntoView({ block: "nearest" }); } // the button too: in a short window a card is taller than the space
    } // Home itself opens at the top
    void drawNext();
  });
}

export { openHome };
