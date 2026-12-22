import { SETTING_BY_ID, migrate } from "../core/model";
import { Render2D } from "./render2d";
import { Keeper, changedWords } from "./earlier-maps";
import type { GridMap, Level } from "../core/types";

/* ======================================================================
   SECTION: EARLIER MAPS, THE DIALOG
   Picture cards of the maps this browser keeps, newest first. The rules
   about what is kept are in earlier-maps.ts. The pictures are drawn one at
   a time, and only for the cards in view, so a long list opens at once.
   ====================================================================== */

/** What the dialog borrows from UI, which owns dialogs and notices. */
interface DialogKit {
  h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Record<string, unknown> | null, ...kids: unknown[]): HTMLElementTagNameMap[K];
  openModal(content: unknown[], onClose?: (() => void) | null, extraClass?: string): void;
  closeModal(): boolean;
  /** onNo runs when the DM says no, by any route. */
  confirmBox(title: string, message: string, yes: string, onYes: () => void, loses?: boolean, onNo?: () => void): void;
  toast(message: string, kind?: "error" | "warn"): void;
  /** Open a kept map in the editor. */
  openMap(id: string): Promise<void>;
}
/** back: reopen the dialog this one was opened from. focus: put the keyboard on this card, or on the first when it is gone. */
interface DialogOptions { back?: () => void; focus?: string | null }

const PICTURE = { w: 440, h: 248 };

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

function openEarlierMaps(kit: DialogKit, styleId: string, o: DialogOptions = {}): void {
  const { h } = kit, trouble = Keeper.failing();
  const grid = h("div", { class: "kept-grid" }, h("p", { class: "kept-none", text: "Looking for your maps…" }));
  const close = h("button", { class: "btn", type: "button", text: o.back ? "Back" : "Close", onclick: () => { kit.closeModal(); if (o.back) o.back(); } });
  kit.openModal([
    h("div", { class: "kept-head" }, h("h1", { text: "Earlier maps" }),
      h("p", { text: trouble === "full" ? "This browser's storage is full, so it cannot keep any more maps. Remove the ones you no longer need. To keep one, open it and save it to a file first."
        : trouble ? "This browser is blocking storage, so it is not keeping your maps. Open each map you need and save it to a file."
        : "This browser keeps the maps you work on, newest first. Click one to open it. To use a map on another computer, save it to a file." })),
    grid, h("div", { class: "foot" }, close),
  ], null, "kept");

  const waiting = new Map<HTMLElement, () => Promise<void>>();
  let drawing = false;
  /** Draw the first card in view that has no picture yet, then look again. It stops when the dialog closes. */
  async function drawNext() {
    if (drawing || !grid.isConnected) return;
    const box = grid.getBoundingClientRect();
    const next = [...waiting.keys()].find((el) => { const r = el.getBoundingClientRect(); return r.bottom > box.top - 200 && r.top < box.bottom + 200; });
    if (!next) return;
    drawing = true;
    const draw = waiting.get(next)!; waiting.delete(next);
    await draw();
    drawing = false;
    setTimeout(() => void drawNext(), 0); // let a click or a scroll in between two pictures
  }
  grid.addEventListener("scroll", () => void drawNext(), { passive: true });

  let opening = false;
  void Keeper.list().then((maps) => {
    if (!grid.isConnected) return;
    if (!maps.length) { grid.replaceChildren(h("p", { class: "kept-none", text: "There are no earlier maps in this browser." })); return; }
    const openId = Keeper.openId(), now = Date.now();
    grid.replaceChildren(...maps.map((m) => {
      const isOpen = m.id === openId, name = m.name || "Untitled map", setting = SETTING_BY_ID[m.settingId] ? SETTING_BY_ID[m.settingId].name : "Unknown setting";
      const cv = h("canvas", { width: 1, height: 1, "aria-hidden": "true" });
      const when = m.unsaved && !isOpen ? "Only until you close this page" : (m.untouched ? "Not edited, made " : "Changed ") + changedWords(m.changedAt, now);
      const small = h("small", { text: when });
      const pick = h("button", { type: "button", class: "kept-open", title: isOpen ? "This is the map you have open" : "Open " + name, onclick: async () => {
        if (isOpen) { kit.closeModal(); return; }
        if (opening) return;
        opening = true;
        try { await kit.openMap(m.id); } finally { opening = false; }
      } }, cv, h("strong", { text: name }), h("span", { class: "kept-setting", text: setting }), small);
      const last = isOpen ? h("span", { class: "kept-now", text: "Open now" }) : h("button", { type: "button", class: "btn small kept-remove", text: "Remove…", "aria-label": "Remove " + name, onclick: () => {
        const again = (focus: string | null) => openEarlierMaps(kit, styleId, { back: o.back, focus });
        kit.confirmBox("Remove “" + name + "”?", "This deletes the map from this browser, and it cannot be brought back. A file you saved it to is not touched. To keep a copy, choose Cancel, open the map and save it to a file.", "Remove", () => {
          Keeper.remove(m.id).then(() => { kit.toast("Removed “" + name + "”."); again(null); }, () => { kit.toast("This browser could not remove “" + name + "”. Try again, or reload the page.", "error"); again(m.id); });
        }, true, () => again(m.id));
      } });
      const card = h("div", { class: "kept-card" + (isOpen ? " on" : ""), "data-kept": m.id }, pick, last);
      waiting.set(card, async () => {
        try {
          const kept = await Keeper.read(m.id);
          if (kept && grid.isConnected) drawPicture(cv, migrate(JSON.parse(kept.doc)), styleId);
        } catch (e) { card.classList.add("bad"); small.textContent = "This version cannot open it"; }
      });
      return card;
    }));
    const cards = [...grid.querySelectorAll<HTMLElement>(".kept-card")], at = cards.find((c) => c.dataset.kept === o.focus) || cards[0];
    const active = document.activeElement;
    if (!active || active === document.body || active === close) { at.querySelector<HTMLElement>(".kept-open")!.focus({ preventScroll: true }); at.scrollIntoView({ block: "nearest" }); }
    void drawNext();
  });
}

export { openEarlierMaps };
