import { loneSecrets, playerView } from "../core/model";
import type { NamedCreatures } from "../core/model";
import { Render2D } from "./render2d";
import { PRINT_MAX_MARGIN, PRINT_MAX_OVERLAP, PRINT_MIN_MARGIN, drawPrintPage, fewerPagesOrientation, labelBoxes, pagesToPrint, planPages, printExtra } from "./print-map";
import type { PrintOrientation, PrintPage, PrintPageOptions, PrintPaper, PrintPlan } from "./print-map";
import type { GridMap, Level } from "../core/types";
import type { IOApi, RenderMap } from "./types";

/* ======================================================================
   SECTION: PRINT AT ONE INCH A SQUARE, THE DIALOG (issue #33)
   The pages are planned and drawn in print-map.ts. This file holds the
   options, the preview, and the two ways out: the browser's print dialog
   and PNG files. It imports nothing that owns a dialog or a file, so that
   UI can import it without a cycle: the caller hands those in.
   ====================================================================== */

/** What the dialog takes from its caller. UI owns dialogs and notices, and IO owns the print and save routes. */
interface PrintDialogKit {
  h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Record<string, unknown> | null, ...kids: unknown[]): HTMLElementTagNameMap[K];
  openModal(content: unknown[], onClose?: (() => void) | null, extraClass?: string): void;
  closeModal(): boolean;
  toast(message: string, kind?: "error" | "warn"): void;
  io: Pick<IOApi, "clearPrintPages" | "fileName" | "printPages" | "savePages">;
  /** The "Creatures you named" control, which every dialog with Creatures shares. onPick runs after a choice. */
  namedPick(id: string, onPick: () => void): { label: HTMLLabelElement; pick: HTMLSelectElement; value(): NamedCreatures };
  /** The open map and the level to print. Neither is changed. */
  map: GridMap; level: Level;
  /** The editor's Grid and Light switches, as Export PNG takes them. */
  showGrid: boolean; showLight: boolean;
}

/** What a Player copy still gives away, for the windows that make one. lone: how many secret doors it shows as a wall on its own (loneSecrets). */
const loneText = (lone: number): string => (lone === 1 ? "a secret door shows as a lone wall. Draw walls beside it to hide\u00a0it." : lone + " secret doors show as lone walls. Draw walls beside them to hide\u00a0them.");
/** The line beside the buttons that says which copy a picture or a print is. It is brass when the picture gives a secret away.
    labels: the DM copy shows labels, which Export PNG can leave out. lone: the secret doors that a Player copy shows as a wall on its own (loneSecrets). */
function showCopy(line: HTMLElement, player: boolean, labels: boolean, lone: number): void {
  line.textContent = !player ? "This is the DM copy, with secret doors" + (labels ? ", traps and labels" : " and traps") + ". A note on a square shows as a mark, without its\u00a0text."
    : !lone ? "This is the Player copy, without\u00a0secrets."
    : "This is the Player copy, but " + loneText(lone);
  line.classList.toggle("dm", !player || lone > 0);
}
/** What the Player copy box does, for the windows that have one with Creatures beside it. */
const PLAYER_HINT = "Player copy hides secret doors, hidden traps, DM markers, labels, notes and creatures. Tick Creatures to show them. A label such as Goblin\u00a03 stays. A creature you named shows its kind and a new number, or nothing, as you\u00a0choose.";

/** A level's name as a window shows it: the first 40 letters of a long one. Put it on the page as text, never as HTML. */
function shortName(name: string): string {
  const letters = Array.from(name);
  return letters.length > 40 ? letters.slice(0, 40).join("").trimEnd() + "…" : letters.join("");
}

/** The most sheets one Print hands to the browser, which holds them all at once. A 40 by 40 level is 30 sheets at the starting settings. */
const PRINT_LIMIT = 80;
const PAPER_NAMES: [PrintPaper, string][] = [["letter", "Letter (8.5 × 11 in)"], ["a4", "A4"]];
const sheetWord = (n: number) => n + (n === 1 ? " page" : " pages");
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A landscape page laid on its side on a portrait sheet. printPages asks the browser for portrait paper, and a sheet printed this way comes out the same, at the same size. */
function onItsSide(cv: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement("canvas"); out.width = cv.height; out.height = cv.width;
  const c = out.getContext("2d")!;
  c.translate(out.width, 0); c.rotate(Math.PI / 2); c.drawImage(cv, 0, 0);
  return out;
}

/** A drawn page as printPages takes it, holding the page's PNG text instead of its canvas of 8 million pixels, so that a long print holds one page's canvas at a time, and for a moment a landscape page's turned copy.
    printPages reads a page's width, height and toDataURL once each. wanted() false (the dialog was closed) makes it stop before the print dialog opens. */
function heldPage(cv: HTMLCanvasElement, wanted: () => boolean): HTMLCanvasElement {
  let url = cv.toDataURL("image/png");
  const page = { width: cv.width, height: cv.height, toDataURL: () => { if (!wanted()) throw new Error("Cancelled."); const out = url; url = ""; return out; } };
  return page as unknown as HTMLCanvasElement;
}

/** File > Print at one inch a square. */
function openPrintDialog(kit: PrintDialogKit): void {
  const { h, io, map, level } = kit;
  io.clearPrintPages(); // A cancelled print may never have fired afterprint.

  let style = "print", margin = 0.4, overlap = 0.5, picked: PrintOrientation | null = null, busy = false;
  const paper = h("select", { id: "print-paper" }, PAPER_NAMES.map(([v, t]) => h("option", { value: v, text: t })));
  const orient = h("select", { id: "print-orient" }, h("option", { value: "portrait", text: "Portrait (upright)" }), h("option", { value: "landscape", text: "Landscape (sideways)" }));
  const marginIn = h("input", { id: "print-margin", type: "number", min: PRINT_MIN_MARGIN, max: PRINT_MAX_MARGIN, step: 0.05, value: margin });
  const overlapIn = h("input", { id: "print-overlap", type: "number", min: 0, max: PRINT_MAX_OVERLAP, step: 0.05, value: overlap });
  const grid = h("input", { id: "print-grid", type: "checkbox", checked: kit.showGrid });
  const player = h("input", { id: "print-player", type: "checkbox", checked: true }); // the pages usually go on the table, so it starts here each time
  const creatures = h("input", { id: "print-creatures", type: "checkbox", disabled: true }); // off unless ticked: a token could give away an ambush
  const named = kit.namedPick("print-named", () => { refresh(); paintCards(); });
  const skip = h("input", { id: "print-skip", type: "checkbox" }), skipText = h("span"); // ticked while there is an empty page, until the DM unticks it
  let skipEmpty = true;
  const lone = loneSecrets(level), at = Math.max(0, map.levels.indexOf(level));
  // The window names the level that prints, as Export and Share do. The DM's screen only: no name goes on a Player copy.
  const which = "“" + shortName(level.name) + "”" + (map.levels.length > 1 ? " (level\u00a0" + (at + 1) + "\u00a0of\u00a0" + map.levels.length + ")" : "");
  const copy = h("p", { id: "print-copy", class: "copy-line", "aria-live": "polite" }); // beside Print, so it is in view however far the window has scrolled
  const total = h("p", { id: "print-total", "aria-live": "polite", tabIndex: -1, style: "outline:none" }); // it takes the keyboard while pages are drawn
  const preview = h("canvas", { id: "print-preview", width: 1, height: 1, role: "img", style: "display:block;max-width:100%;margin:0 auto 8px" });

  /** The level as it prints. A Player copy goes through playerView, so a hidden trap or secret door never reaches a page. */
  const shown = (): Level => (player.checked ? playerView(level, { creatures: creatures.checked, named: named.value() }) : level);
  const labels = () => (player.checked ? creatures.checked : true);
  const renderMap = (drawn: Level): RenderMap => ({ settingId: map.settingId, gridFeetPerCell: map.gridFeetPerCell, levels: [drawn] }); // no map name goes to the drawing
  function plan(): PrintPlan {
    const input = { width: level.width, height: level.height, extra: printExtra(style), paper: paper.value as PrintPaper, margin, overlap };
    return planPages({ ...input, orientation: picked || fewerPagesOrientation(input) });
  }

  /** The level and its band (bandX and bandY squares) in one look at z pixels a square, its corner at ox, oy, with no page lines. */
  function drawMap(cv: HTMLCanvasElement, styleId: string, drawn: Level, z: number, ox: number, oy: number, dpr: number, bandX: number, bandY: number) {
    const scene = { map: renderMap(drawn), level: drawn, pxPerCell: z, originX: ox + bandX * z, originY: oy + bandY * z, dpr, styleId, showGrid: grid.checked && z >= 6 * dpr, showLight: kit.showLight, overlay: {}, bandX, bandY };
    const rect = { x: ox, y: oy, w: (level.width + 2 * bandX) * z, h: (level.height + 2 * bandY) * z };
    Render2D.drawTile(cv.getContext("2d")!, scene, rect, labels() && z >= 16 * dpr);
  }

  /* ---- the map looks, each a picture of this level ---- */
  const cards = Object.keys(Render2D.STYLES).map((id) => {
    const cv = h("canvas", { width: 200, height: 200, "aria-hidden": "true", style: "aspect-ratio:1" });
    const button = h("button", { type: "button", class: "setting-card compact", "data-style": id, onclick: () => { style = id; refresh(); } },
      cv, h("strong", {}, Render2D.STYLES[id].name, id === "print" ? [" ", h("span", { class: "beta", text: "Beta" })] : null)); // the space: a screen reader says "Print Beta", not one word
    // On a narrow screen Firefox can tab to the second row behind the sticky footer.
    // After the browser scrolls, leave the whole card and its focus ring above the buttons.
    button.addEventListener("focus", () => requestAnimationFrame(() => {
      const dialog = button.closest(".print-dialog");
      if (!dialog || !button.matches(":focus-visible")) return;
      const overlap = button.getBoundingClientRect().bottom + 4 - dialog.querySelector(".foot")!.getBoundingClientRect().top;
      if (overlap > 0) dialog.scrollTop += Math.ceil(overlap);
    }));
    return { id, cv, button };
  });
  function paintCards() {
    const drawn = shown();
    for (const { id, cv } of cards) {
      const extra = printExtra(id), z = Math.min(cv.width / (level.width + 2 * extra), cv.height / (level.height + 2 * extra));
      const c = cv.getContext("2d")!; c.clearRect(0, 0, cv.width, cv.height);
      drawMap(cv, id, drawn, z, (cv.width - (level.width + 2 * extra) * z) / 2, (cv.height - (level.height + 2 * extra) * z) / 2, 2, extra, extra);
    }
  }

  /* ---- the preview: the level with the sheets drawn over it ---- */
  let base: HTMLCanvasElement | null = null, baseKey = "";
  function paintPreview(p: PrintPlan, out: Set<PrintPage>) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), tall = Math.max(220, Math.min(500, window.innerHeight - 290));
    const z = Math.min(600 / p.mapW, tall / p.mapH, 48) * dpr, w = Math.max(1, Math.round(p.mapW * z)), ht = Math.max(1, Math.round(p.mapH * z));
    const key = [style, grid.checked, player.checked, creatures.checked, named.value(), w, ht, p.extraX, p.extraY].join("|");
    if (!base || key !== baseKey) {
      base = document.createElement("canvas"); base.width = w; base.height = ht; baseKey = key;
      drawMap(base, style, shown(), z, 0, 0, dpr, p.extraX, p.extraY);
    }
    preview.width = w; preview.height = ht; preview.style.width = w / dpr + "px";
    const c = preview.getContext("2d")!; c.drawImage(base, 0, 0);
    const line = Math.max(1, dpr);
    if (out.size) { // grey over the sheets left out, but not over what a printed sheet shows of them
      c.fillStyle = "rgba(92,100,106,.86)";
      for (const { map: m } of out) c.fillRect(m.x0 * z, m.y0 * z, (m.x1 - m.x0) * z, (m.y1 - m.y0) * z);
      c.save(); c.beginPath();
      for (const page of p.pages) if (!out.has(page)) c.rect(page.map.x0 * z, page.map.y0 * z, (page.map.x1 - page.map.x0) * z, (page.map.y1 - page.map.y0) * z);
      c.clip(); c.drawImage(base, 0, 0); c.restore();
    }
    for (const page of p.pages) {
      const x = page.map.x0 * z, y = page.map.y0 * z, pw = (page.map.x1 - page.map.x0) * z, ph = (page.map.y1 - page.map.y0) * z, left = out.has(page);
      if (!left) { // the strips this sheet shares with the one before it, when that one prints too
        c.fillStyle = "rgba(217,168,74,.28)";
        if (page.col > 0 && !out.has(p.pages[page.index - 1])) c.fillRect(x, y, p.overlap * z, ph);
        if (page.row > 0 && !out.has(p.pages[page.index - p.cols])) c.fillRect(x, y, pw, p.overlap * z);
      }
      c.lineWidth = 2 * line; c.strokeStyle = "rgba(10,14,16,.8)"; c.strokeRect(x + line, y + line, pw - 2 * line, ph - 2 * line);
      c.lineWidth = line; c.strokeStyle = left ? "#aab3b8" : "#f0c265"; c.strokeRect(x + line, y + line, pw - 2 * line, ph - 2 * line);
    }
    // The labels go on after every outline, so a neighbouring sheet never crosses one. Each sits in the middle of the part only its own sheet shows.
    c.textAlign = "center"; c.textBaseline = "middle";
    for (const page of p.pages) {
      const x0 = page.map.x0 + (page.col > 0 ? p.overlap : 0), x1 = page.map.x1 - (page.col < p.cols - 1 ? p.overlap : 0);
      const y0 = page.map.y0 + (page.row > 0 ? p.overlap : 0), y1 = page.map.y1 - (page.row < p.rows - 1 ? p.overlap : 0);
      const cx = (x0 + x1) / 2 * z, cy = (y0 + y1) / 2 * z, room = Math.min((page.map.x1 - page.map.x0), (page.map.y1 - page.map.y0)) * z;
      const size = Math.max(8 * dpr, Math.min(14 * dpr, room * 0.2));
      c.font = "600 " + size + "px system-ui, -apple-system, 'Segoe UI', sans-serif";
      const tw = c.measureText(page.label).width + size * 0.8;
      c.fillStyle = "rgba(16,21,24,.72)"; c.fillRect(cx - tw / 2, cy - size * 0.75, tw, size * 1.5);
      c.fillStyle = out.has(page) ? "#aab3b8" : "#fff"; c.fillText(page.label, cx, cy + size * 0.05);
    }
  }

  /** The plan, the pages that will print and the ones left out, as the options stand. */
  function choose() {
    const p = plan(), drawn = shown(), needed = new Set(pagesToPrint(drawn, p, labels() ? labelBoxes(renderMap(drawn), drawn, p, style) : [])), empty = p.pages.filter((page) => !needed.has(page));
    const out = new Set(skipEmpty ? empty : []);
    return { p, drawn, empty, out, list: p.pages.filter((page) => !out.has(page)) };
  }

  function refresh() {
    const { p, empty, out, list } = choose();
    orient.value = p.paperW > p.paperH ? "landscape" : "portrait";
    creatures.disabled = !player.checked;
    named.pick.disabled = !player.checked || !creatures.checked;
    for (const { id, button } of cards) { button.classList.toggle("on", id === style); button.setAttribute("aria-pressed", id === style ? "true" : "false"); }
    showCopy(copy, player.checked, true, lone);
    skip.disabled = !empty.length; skip.checked = skipEmpty && !!empty.length;
    // What it leaves out is empty, or only repeats a neighbour's strip (pagesToPrint). The last two words stay together.
    skipText.textContent = !empty.length ? "Leave out empty or repeated pages (none\u00a0here)" : "Leave out " + empty.length + " empty or repeated\u00a0" + (empty.length === 1 ? "page" : "pages");
    const n = list.length, across = p.cols + " across and " + p.rows + " down";
    total.textContent = !n ? "Every page is empty, so there is nothing to print."
      : (out.size ? sheetWord(n) + " to print, of " + p.pages.length + ": " + across + "." : n === 1 ? "1 page." : sheetWord(n) + ": " + across + ".")
        + (n > PRINT_LIMIT ? " Print takes up to " + PRINT_LIMIT + " pages at a time, so save these as PNG files." : "");
    printBtn.disabled = !n || n > PRINT_LIMIT; pngBtn.disabled = !n;
    paintPreview(p, out);
    preview.setAttribute("aria-label", "The level split into " + sheetWord(p.pages.length) + ": " + p.pages.map((page) => page.label + (out.has(page) ? " (left out)" : "")).join(", "));
    preview.dataset.pages = p.pages.map((page) => page.label).join(" ");
    preview.dataset.out = p.pages.filter((page) => out.has(page)).map((page) => page.label).join(" ");
  }

  /** Draw the pages one at a time and give each to take(), which answers false to stop. The dialog stays open so Cancel, Esc or a click outside it can stop the run. */
  async function run(take: (cv: HTMLCanvasElement, n: number, p: PrintPlan) => Promise<boolean>, done: () => Promise<void>, stopped: () => string) {
    if (busy) return;
    busy = true;
    const { p, drawn, list } = choose();
    // Everything a page needs is read now, so it cannot change under the run. Only a DM copy gets the names.
    const options: Omit<PrintPageOptions, "index"> = { map: renderMap(drawn), level: drawn, plan: p, styleId: style, showGrid: grid.checked, showLight: kit.showLight, labels: labels(), player: player.checked, title: player.checked ? undefined : map.name + " · " + level.name };
    const fields = [...total.closest(".modal")!.querySelectorAll<HTMLInputElement>("input, select, button")].filter((el) => el.id !== "print-cancel");
    const were = fields.map((el) => el.disabled), from = document.activeElement as HTMLElement | null;
    for (const el of fields) el.disabled = true;
    total.focus({ preventScroll: true }); // the button that was pressed is off now, and a page with no focus loses the keyboard's place. Not Cancel: a held Enter key would press it
    const open = () => total.isConnected;
    try {
      for (let n = 0; n < list.length; n++) {
        total.textContent = "Drawing page " + (n + 1) + " of " + list.length + "…";
        await wait(20); // let the browser show the count and take a click on Cancel
        if (!open()) return kit.toast(stopped());
        const cv = drawPrintPage({ ...options, index: list[n].index, sheet: { number: n + 1, of: list.length } });
        try { if (!(await take(cv, n, p))) return; } finally { cv.width = 0; }
      }
      await wait(20);
      if (!open()) return kit.toast(stopped());
      await done();
    } catch (e) {
      if (open()) kit.toast("Could not finish the pages: " + (e as Error).message, "error");
      else kit.toast(stopped());
    } finally {
      busy = false;
      if (open()) { fields.forEach((el, i) => { el.disabled = were[i]; }); refresh(); from?.focus({ preventScroll: true }); }
    }
  }

  function print() {
    const pages: HTMLCanvasElement[] = [], size = paper.value;
    void run(async (cv, _n, p) => {
      const sheet = p.paperW > p.paperH ? onItsSide(cv) : cv;
      pages.push(heldPage(sheet, () => total.isConnected));
      sheet.width = 0;
      return true;
    }, async () => {
      total.textContent = "Opening the print dialog…";
      await io.printPages(pages, size);
      if (total.isConnected) kit.closeModal();
    }, () => "Print cancelled.");
  }

  function savePng() {
    // A Player copy goes to the players, so its files carry neither the map name nor the level name (either can give the plot away).
    const name = player.checked ? "handout-level-" + (at + 1) + "-player-print"
      : io.fileName(map).replace(".battlemap.json", "") + "-" + (level.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "level") + "-print";
    let saved = 0;
    void run(async (cv, n) => {
      if (n && n % 3 === 0) await wait(500); // Give the browser time to start downloads before sending another group.
      if (!total.isConnected) { kit.toast("Stopped after saving " + sheetWord(saved) + "."); return false; }
      const ok = await io.savePages([cv], name, n + 1); // the file's number is the page number in its footer
      if (ok) { saved++; return true; }
      // savePages answers false both when files cannot be downloaded here and when the browser could not encode the page.
      if (ok === null) kit.toast(saved ? "Stopped after saving " + sheetWord(saved) + "." : "Save cancelled.");
      else kit.toast("The browser could not save page " + (n + 1) + ". Use Print instead.", "error");
      return false;
    }, async () => { kit.toast("Saved " + sheetWord(saved) + "."); kit.closeModal(); }, () => "Stopped after saving " + sheetWord(saved) + ".");
  }

  const printBtn = h("button", { class: "btn primary", type: "button", id: "print-go", text: "Print", "data-autofocus": true, onclick: print });
  const pngBtn = h("button", { class: "btn", type: "button", id: "print-png", text: "Save pages as PNG", onclick: savePng });
  paper.onchange = refresh;
  orient.onchange = () => { picked = orient.value as PrintOrientation; refresh(); };
  // While a number is being typed, the plan brings it into range; leaving the field writes the value used back into it.
  marginIn.oninput = () => { if (Number.isFinite(marginIn.valueAsNumber)) { margin = marginIn.valueAsNumber; refresh(); } };
  overlapIn.oninput = () => { if (Number.isFinite(overlapIn.valueAsNumber)) { overlap = overlapIn.valueAsNumber; refresh(); } };
  marginIn.onchange = () => { margin = plan().margin; marginIn.value = String(Math.round(margin * 100) / 100); refresh(); };
  overlapIn.onchange = () => { overlap = plan().overlap; overlapIn.value = String(Math.round(overlap * 100) / 100); refresh(); };
  skip.onchange = () => { skipEmpty = skip.checked; refresh(); };
  grid.onchange = player.onchange = creatures.onchange = () => { refresh(); paintCards(); };

  kit.openModal([
    h("h1", { text: "Print at one inch a square" }),
    h("p", { text: "Prints " + which + ", true to size for miniatures. A large level splits over pages that overlap and tape\u00a0together." }),
    // Above the preview at every width: which copy prints matters more than how it looks, and a narrow window shows only its top.
    h("div", { class: "name-row print-who" }, h("label", { class: "check", for: "print-player" }, player, "Player copy"), h("label", { class: "check", for: "print-creatures" }, creatures, "Creatures"), named.label),
    h("p", { class: "hint", text: PLAYER_HINT }),
    h("div", { class: "print-body" },
      h("div", { class: "print-view" }, preview,
        // The last two words of each hint stay together (\u00a0): Firefox has no text-wrap: pretty.
        h("p", { class: "hint", text: "Each box is one sheet of paper. A shaded strip prints on two sheets, so lay one over the other and tape\u00a0them." })),
      h("div", { class: "print-opts" },
        h("div", { class: "settings print-looks", role: "group", "aria-label": "Map look" }, cards.map((c) => c.button)),
        h("div", { class: "name-row" }, h("label", { for: "print-paper" }, "Paper", paper), h("label", { for: "print-orient" }, "Orientation", orient)),
        h("div", { class: "name-row" }, h("label", { for: "print-margin" }, "Margin (inches)", marginIn), h("label", { for: "print-overlap" }, "Overlap (inches)", overlapIn)),
        h("div", { class: "name-row" }, h("label", { class: "check", for: "print-grid" }, grid, "Grid"), h("label", { class: "check", for: "print-skip" }, skip, skipText)),
        total,
        h("p", { class: "hint", text: "In the print window, choose 100 percent or “actual size”, so that one square measures one\u00a0inch." }))),
    h("div", { class: "foot" }, copy, h("button", { class: "btn", type: "button", id: "print-cancel", text: "Cancel", onclick: () => { kit.closeModal(); } }), pngBtn, printBtn),
  ], null, "print-dialog");
  if (!preview.isConnected) return; // another dialog that may not be closed yet kept its place
  paintCards();
  refresh();
}

export { PLAYER_HINT, loneText, openPrintDialog, shortName, showCopy };
