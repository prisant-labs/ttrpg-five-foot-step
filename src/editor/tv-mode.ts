import { clamp, loneSecrets, playerView } from "../core/model";
import type { NamedCreatures } from "../core/model";
import type { GridMap, Level } from "../core/types";
import type { FullScreen } from "../platform/types";
import { Render2D } from "./render2d";
import { loneText } from "./print-dialog";
import { printExtra } from "./print-map";

/* ======================================================================
   SECTION: TV MODE (issue #39)
   One level of the open map with no editor around it, one square to one
   inch, for a TV or monitor that lies flat on the table. A browser does not
   know how big a screen is, so the DM matches an outline to a bank card
   first. The players look at this screen: only a Player copy is ever drawn,
   and no name of the map, a level or a creature the DM named is written.
   It reads the map and changes nothing: the level, the place and the switch
   are its own, not the editor's. The caller hands in the window, the keys,
   full screen and the stored scale, so this file imports none of their owners.
   ====================================================================== */

/* ---------------- the arithmetic (tests/tv-mode.test.ts) ---------------- */

/** A bank card (ISO/IEC 7810, ID-1) in millimetres. Every bank card has this size. */
const CARD_W = 85.6, CARD_H = 53.98, INCH = 25.4;
/** How wide a card is on this screen in CSS pixels, and the device pixel ratio it was matched at. Kept in the browser, never in a map. */
interface TvScale { card: number; dpr: number }
/** The narrowest and widest card in device pixels: about 18 and 475 pixels to an inch, from a projector to a sharp laptop screen. */
const CARD_MIN = 60, CARD_MAX = 1600;

/** Device pixels in one square, which is one inch. Never rounded: half a pixel a square would add up to millimetres over the screen. */
const squareSize = (s: TvScale): number => s.card * s.dpr * INCH / CARD_W;
/** A card width brought inside the limits, in CSS pixels. */
const clampCard = (card: number, dpr: number): number => clamp(card, CARD_MIN / dpr, CARD_MAX / dpr);
/** Browser zoom, the system's display scaling or another screen gives another ratio, and a CSS pixel then has another size. */
const sameRatio = (a: number, b: number): boolean => Math.abs(a - b) < 0.001;
/** What the browser kept, or null for anything that is not a scale this version could have written. */
function readScale(v: unknown): TvScale | null {
  const s = v as Partial<TvScale> | null, ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
  return s && typeof s === "object" && ok(s.card) && ok(s.dpr) && Math.abs(clampCard(s.card, s.dpr) - s.card) < 0.01 ? { card: s.card, dpr: s.dpr } : null;
}
/** The outline to start from: the last match at the same number of device pixels, which is right after a change of zoom, or 96 CSS pixels to an inch. */
const firstCard = (kept: TvScale | null, dpr: number): number => clampCard(kept ? kept.card * kept.dpr / dpr : CARD_W / INCH * 96, dpr);

/** The square at the middle of the screen when TV mode opens, along one axis: the one the DM looked at, moved so that the screen shows as much of the level
    as it can. A level that fits is centred. shows: squares the screen holds. */
const openingCentre = (at: number, squares: number, shows: number): number => (squares <= shows ? squares / 2 : clamp(at, shows / 2, squares - shows / 2));
/** Moving the map keeps the middle of the screen on the level. So an outer square can always come away from an edge that the TV cuts off. */
const clampCentre = (at: number, squares: number): number => clamp(at, 0, squares);
/** The middle after a move, along one axis. at may lie off a smaller level than the one it was chosen on, and that level is then drawn at its limit. A move starts from there,
    and one that changes nothing on the screen leaves the place alone, so that the larger level comes back where it was. */
function moveCentre(at: number, by: number, squares: number): number { const from = clampCentre(at, squares), to = clampCentre(from + by, squares); return to === from ? at : to; }
/** Where the level's left or top edge is, in whole device pixels, so that a moved picture lands on the same pixels. */
const originOf = (centre: number, screen: number, square: number): number => Math.round(screen / 2 - centre * square);

interface Box { x: number; y: number; w: number; h: number }
/** The part of a box on the screen that the level covers, in whole device pixels, or null. extra: squares the look draws beyond the level's edge. */
function mapPart(box: Box, originX: number, originY: number, square: number, width: number, height: number, extra: number): Box | null {
  const x = Math.max(box.x, Math.floor(originX - extra * square)), y = Math.max(box.y, Math.floor(originY - extra * square));
  const w = Math.min(box.x + box.w, Math.ceil(originX + (width + extra) * square)) - x, h = Math.min(box.y + box.h, Math.ceil(originY + (height + extra) * square)) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}
/** What has to be drawn after the picture moved by dx, dy: the strips that came into view, or the whole screen after a long jump. */
function newStrips(dx: number, dy: number, W: number, H: number): Box[] {
  if (Math.abs(dx) >= W || Math.abs(dy) >= H) return [{ x: 0, y: 0, w: W, h: H }];
  const out: Box[] = [];
  if (dx) out.push({ x: dx > 0 ? 0 : W + dx, y: 0, w: Math.abs(dx), h: H });
  if (dy) out.push({ x: 0, y: dy > 0 ? 0 : H + dy, w: W, h: Math.abs(dy) });
  return out;
}

/* ---------------- the screen ---------------- */

/** Answers whether it took the key. The caller then keeps the key from the editor. */
type TvKeys = (ev: KeyboardEvent) => boolean;
interface TvModeKit {
  h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Record<string, unknown> | null, ...kids: unknown[]): HTMLElementTagNameMap[K];
  openModal(content: unknown[], onClose?: (() => void) | null, extraClass?: string): void;
  closeModal(): boolean;
  /** Asks in the editor before TV mode opens. onYes has to run inside the click or key that says yes, because a browser gives full screen only then. */
  confirmBox(title: string, message: string, yes: string, onYes: () => void, loses?: boolean): void;
  /** Every key goes to this function first, in every view, until it is given null. */
  takeKeys(keys: TvKeys | null): void;
  fullScreen: FullScreen;
  scale: { get(): unknown; set(s: TvScale): void };
  /** What the DM lets players see for a creature they named, as in the picture export. */
  named: NamedCreatures;
  /** The open map, the level to start on and the square at the middle of the editor's view. None is changed. */
  map: GridMap; levelIndex: number; at: { x: number; y: number };
  styleId: string; showGrid: boolean; showLight: boolean;
}

/** The buttons go after this long without movement, and the marks at the edges after EDGES_MS. */
const IDLE_MS = 3000, EDGES_MS = 6000;
/** After Escape has closed TV mode, a held or doubled Escape must not reach the editor, where it would drop the selection. */
const ESCAPE_MS = 500;
/** The editor's shortcuts with Ctrl or Cmd, and the browser's own for the same keys. Zoom, reload and the rest stay with the browser. */
const CTRL_KEYS = "sopdvxzya";
/** The last match on this page, for a browser that keeps nothing: the card is then asked for once, and not at every opening. */
let lastScale: TvScale | null = null;
/** The secret doors the DM has agreed to show, for each map opened on this page. The question comes back when they change, and not at every opening. */
const agreed = new WeakMap<GridMap, string>();

/** File > TV mode. A secret door that the Player copy cannot hide is named first, on any level, because Page Down reaches them all. The editor says it, where the players do not
    read it, and the keyboard starts on Cancel, so a held Enter does not show the door. After a yes it is not asked again for the same doors. */
function openTvMode(kit: TvModeKit): void {
  const levels = kit.map.levels, counts = levels.map(loneSecrets), lone = counts.reduce((a, b) => a + b, 0);
  const doors = JSON.stringify([counts, levels.map((L) => L.edges.filter((e) => e.type === "secret").map((e) => [e.x, e.y, e.side]))]);
  if (!lone || agreed.get(kit.map) === doors) { showTv(kit); return; }
  const where = levels.length > 1 ? " Look on: " + levels.filter((_, i) => counts[i]).map((L) => L.name).join(", ") + "." : "";
  kit.confirmBox("Players would see " + (lone === 1 ? "a secret\u00a0door" : lone + " secret\u00a0doors"), "TV mode shows the Player copy, but " + loneText(lone) + where.replace(/ (\S+)$/, "\u00a0$1"), "Open anyway", () => { agreed.set(kit.map, doors); showTv(kit); }, true);
}
function showTv(kit: TvModeKit): void {
  const { h, map } = kit;
  let dpr = window.devicePixelRatio || 1, scale = readScale(kit.scale.get()) || lastScale, card = firstCard(scale, dpr);
  let levelIndex = kit.levelIndex, cx = 0, cy = 0, settled = false, closed = false, full = false;
  /** Why the card is asked for: the first time, because the DM asked (C), or because the pixel ratio changed. null while the map shows. */
  let step: "first" | "again" | "ratio" | null = null;

  const cv = h("canvas", { id: "tv-map", tabIndex: -1, role: "img", "data-autofocus": true, "aria-label": "The map for the players, one square to one inch" }), c = cv.getContext("2d")!;

  /* ---- the map ---- */
  const creatures = h("input", { id: "tv-creatures", type: "checkbox", onchange: () => redraw() }); // off each time TV mode opens: a token could give away an ambush
  let shown: Level | null = null, shownKey = "";
  /** The level as the players may see it. Nothing else reaches the canvas. */
  function level(): Level {
    const key = levelIndex + "|" + creatures.checked;
    if (!shown || key !== shownKey) { shown = playerView(map.levels[levelIndex], { creatures: creatures.checked, named: kit.named }); shownKey = key; }
    return shown;
  }
  let drawn: { ox: number; oy: number } | null = null, raf = 0; // where the level is in the picture on the canvas, or null when that picture is of no use
  function drawBox(box: Box, L: Level, ox: number, oy: number, z: number) {
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "#000"; c.fillRect(box.x, box.y, box.w, box.h);
    const part = mapPart(box, ox, oy, z, L.width, L.height, printExtra(kit.styleId));
    if (!part) return;
    // No name goes to the drawing, and no level below. The pen is never so thick that the renderer leaves out marks and labels, which it does for a square of few CSS pixels.
    const scene = { map: { settingId: map.settingId, gridFeetPerCell: map.gridFeetPerCell, levels: [L] }, level: L, pxPerCell: z, originX: ox, originY: oy, dpr: Math.min(dpr, z / 24),
      styleId: kit.styleId, showGrid: kit.showGrid, showLight: kit.showLight, overlay: {} };
    Render2D.drawTile(c, scene, { ...part, pad: 1 }, creatures.checked);
  }
  /** The opening place holds until the DM moves the map or changes level. Full screen comes after the first picture, and the place is then worked out again for the larger screen. */
  function place() {
    if (settled || !scale) return;
    const L = level(), z = squareSize(scale);
    cx = openingCentre(kit.at.x, L.width, cv.width / z); cy = openingCentre(kit.at.y, L.height, cv.height / z);
  }
  function paint() {
    raf = 0;
    if (step || !scale || !cv.width) return;
    const W = cv.width, H = cv.height, z = squareSize(scale), L = level();
    place();
    const ox = originOf(clampCentre(cx, L.width), W, z), oy = originOf(clampCentre(cy, L.height), H, z), dx = drawn ? ox - drawn.ox : W, dy = drawn ? oy - drawn.oy : H;
    if (drawn && (dx || dy)) { c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(cv, dx, dy); }
    for (const box of newStrips(dx, dy, W, H)) drawBox(box, L, ox, oy, z);
    drawn = { ox, oy };
    Object.assign(box.dataset, { square: String(z), originX: String(ox), originY: String(oy), level: String(levelIndex + 1) });
  }
  const refresh = () => { if (!raf) raf = requestAnimationFrame(paint); };
  const redraw = () => { drawn = null; refresh(); };
  function move(dx: number, dy: number) { place(); settled = true; const L = level(); cx = moveCentre(cx, dx, L.width); cy = moveCentre(cy, dy, L.height); refresh(); }
  /** The levels run down the editor's list, so Page Up goes to the one above in it. The place stays, so that stairs stay under the same miniature, also after a visit to a level too small for it. */
  function goLevel(by: number) {
    const to = clamp(levelIndex + by, 0, map.levels.length - 1);
    if (to !== levelIndex) { place(); settled = true; levelIndex = to; }
    upBtn.disabled = levelIndex === 0; downBtn.disabled = levelIndex === map.levels.length - 1;
    levelNo.textContent = "Level\u00a0" + (levelIndex + 1); // its number, never its name
    redraw();
  }

  /* ---- the buttons, there while the pointer moves ---- */
  const btn = (id: string, text: string, onclick: () => void, title?: string) => h("button", { id, class: "btn", type: "button", text, title, onclick });
  const upBtn = btn("tv-up", "Level up", () => goLevel(-1), "Page Up"), downBtn = btn("tv-down", "Level down", () => goLevel(1), "Page Down"), levelNo = h("b", { id: "tv-level" });
  const bar = h("div", { class: "tv-bar", role: "toolbar", "aria-label": "TV mode" },
    h("label", { class: "check", for: "tv-creatures" }, creatures, "Creatures"),
    map.levels.length > 1 ? [upBtn, levelNo, downBtn] : null,
    btn("tv-again", "Match the card again", () => ask("again"), "C"), btn("tv-close", "Back to the editor", close, "Escape"),
    h("p", { text: "Drag the map or use the arrow keys to move\u00a0it." + (map.levels.length > 1 ? " Page Up and Page Down change the\u00a0level." : "") }));
  let idle: ReturnType<typeof setTimeout> | undefined;
  function wake() {
    box.classList.remove("idle"); clearTimeout(idle);
    if (step) return;
    idle = setTimeout(() => { box.classList.add("idle"); if (bar.contains(document.activeElement)) cv.focus({ preventScroll: true }); }, IDLE_MS);
  }

  /* ---- the marks at the four edges ---- */
  const edgeText = h("p", { text: "This line runs along all four edges of the screen. If a side is missing, the TV cuts it off. Look for overscan or screen fit in its picture\u00a0settings." }), edges = h("div", { class: "tv-edges", id: "tv-edges", hidden: true }, edgeText);
  let edgeTimer: ReturnType<typeof setTimeout> | undefined, edgesDone = false;

  /* ---- the card ---- */
  const outline = h("div", { class: "tv-card", id: "tv-card" }, h("span", { "aria-hidden": "true" })), why = h("p", { id: "tv-why", class: "tv-why" });
  const tight = h("p", { id: "tv-tight", class: "tv-why", role: "status", text: "This window is too narrow to show the outline as wide as it should be. Make the window wider, then match the\u00a0card." }), match = h("button", { id: "tv-done", class: "btn primary", type: "button", text: "It matches", onclick: done });
  const less = h("button", { id: "tv-less", class: "btn", type: "button", text: "− Smaller" }), more = h("button", { id: "tv-more", class: "btn", type: "button", text: "+ Larger" });
  const cardStep = h("div", { class: "tv-step", id: "tv-step" },
    h("h1", { text: "Match a bank\u00a0card" }), why,
    h("p", { text: "Hold a real bank card flat against the screen, with its top left corner in the top left corner of the outline. Make the outline the same size as the card. Every bank card is 85.6 mm wide, so the editor can then draw one square as one\u00a0inch." }),
    h("div", { class: "tv-row" }, less, more, match), tight,
    h("p", { class: "hint", text: "You can also drag the outline, or press + and -. Hold Shift for bigger steps. Enter means it matches, and Escape goes back to the\u00a0editor." }),
    outline);
  const room = () => window.innerWidth - 32; // the widest outline this window can show
  /** The window only limits what is drawn, never the width itself: a narrow window must not change a good match. An outline that is not drawn at its width cannot be matched. */
  function setCard(px: number) {
    card = clampCard(px, dpr); match.disabled = card > room(); tight.hidden = !match.disabled;
    const seen = Math.min(card, room());
    outline.style.cssText = "width:" + seen + "px;height:" + seen * CARD_H / CARD_W + "px;margin-left:0";
    const over = outline.getBoundingClientRect().right + 16 - window.innerWidth; // a narrow window: the outline moves left before it leaves the screen
    if (over > 0) outline.style.marginLeft = -over + "px";
  }
  /** What the DM asks for with the buttons, the keys or a drag, which goes no further than the window can show. */
  const resize = (px: number) => setCard(px > room() ? Math.max(card, room()) : px);
  const nudge = (by: number, big: boolean) => resize(Math.min(card, room()) + by * (big ? 10 : 1) / dpr); // one device pixel, the smallest step a screen can show
  let holding: ReturnType<typeof setTimeout> | undefined;
  const letGo = () => clearTimeout(holding);
  for (const [b, by] of [[less, -1], [more, 1]] as const) {
    b.onmousedown = (ev) => ev.preventDefault(); // the keyboard stays with the outline: after a press here, Enter means it matches and does not press the button again. Tab still reaches it
    b.onpointerdown = (ev) => {
      if (ev.button) return;
      cv.focus({ preventScroll: true });
      letGo(); nudge(by, ev.shiftKey);
      const again = () => { nudge(by, ev.shiftKey); holding = setTimeout(again, 40); };
      holding = setTimeout(again, 400);
    };
    b.onpointerup = b.onpointerleave = b.onpointercancel = letGo;
    b.onclick = (ev) => { if (!ev.detail) nudge(by, ev.shiftKey); }; // a press by the keyboard, which has no pointer
  }
  function ask(reason: "first" | "again" | "ratio") {
    step = reason; cardStep.hidden = false; bar.hidden = true; edges.hidden = true; clearTimeout(edgeTimer);
    why.hidden = reason !== "ratio";
    why.textContent = "The size of a pixel has changed since you last matched a card. Browser zoom, the display scaling of your computer or another screen can do that. The squares would be the wrong size, so please match the card\u00a0again.";
    wake(); setCard(card); cv.focus({ preventScroll: true });
  }
  function done() { if (match.disabled) return; scale = lastScale = { card, dpr }; kit.scale.set(scale); showMap(); }
  function showMap() {
    letGo(); step = null; cardStep.hidden = true; bar.hidden = false;
    if (!edgesDone) { edgesDone = true; edges.hidden = false; edgeTimer = setTimeout(() => { edges.hidden = true; }, EDGES_MS); }
    cv.focus({ preventScroll: true }); wake(); measure(); redraw();
  }

  /* ---- drags: the outline's size, or the map's place ---- */
  function drag(el: HTMLElement, moved: (dx: number, dy: number) => void) {
    let id: number | null = null, x = 0, y = 0;
    el.onpointerdown = (ev) => { if (id !== null || ev.button) return; id = ev.pointerId; x = ev.clientX; y = ev.clientY; el.setPointerCapture(id); };
    el.onpointermove = (ev) => { if (ev.pointerId !== id) return; const dx = ev.clientX - x, dy = ev.clientY - y; x = ev.clientX; y = ev.clientY; if (dx || dy) moved(dx, dy); };
    el.onpointerup = el.onpointercancel = (ev) => { if (ev.pointerId === id) id = null; };
  }
  let wanted = 0; // the width a drag asks for, which may run past a limit and come back
  drag(outline, (dx) => { wanted += dx; resize(wanted); });
  outline.addEventListener("pointerdown", () => { wanted = Math.min(card, room()); });
  drag(cv, (dx, dy) => { if (scale && !step) move(-dx * dpr / squareSize(scale), -dy * dpr / squareSize(scale)); });

  /* ---- keys ---- */
  const keys: TvKeys = (ev) => {
    const k = ev.key, lk = k.toLowerCase(), onButton = !!(ev.target as Element).closest?.("#tvMode button, #tvMode input");
    if (k === "Escape") { ev.preventDefault(); close(); return true; }
    if (ev.ctrlKey || ev.metaKey) { if (CTRL_KEYS.includes(lk)) ev.preventDefault(); return true; }
    if (k === "Tab") { wake(); return true; } // the browser moves on to the next button
    if ((k === "Enter" || k === " ") && onButton && !ev.repeat) { wake(); return true; } // the button takes it
    if (k.length === 1 || /^(Enter|Alt|Backspace|Arrow|Page)/.test(k)) ev.preventDefault(); // some browsers leave the page on Backspace
    if (ev.altKey) return true;
    if (step) {
      if (k === "+" || k === "=" || k === "ArrowRight" || k === "ArrowUp") nudge(1, ev.shiftKey);
      else if (k === "-" || k === "_" || k === "ArrowLeft" || k === "ArrowDown") nudge(-1, ev.shiftKey);
      else if (k === "Enter" && !ev.repeat) done();
    } else if (k === "ArrowLeft") move(-1, 0); else if (k === "ArrowRight") move(1, 0); else if (k === "ArrowUp") move(0, -1); else if (k === "ArrowDown") move(0, 1);
    else if (k === "PageUp") goLevel(-1); else if (k === "PageDown") goLevel(1);
    else if (lk === "c") ask("again");
    return true;
  };

  /* ---- the size of the screen and of its pixels ---- */
  let exact: { w: number; h: number } | null = null; // device pixels as the browser counts them; Safari does not say
  function measure() {
    const now = window.devicePixelRatio || 1;
    if (!sameRatio(now, dpr)) {
      card = card * dpr / now; dpr = now; exact = null; watchRatio();
      if (!step) { ask("ratio"); return; }
      if (step === "ratio" && scale && sameRatio(scale.dpr, now)) { card = scale.card; showMap(); } // the zoom is back where it was
    }
    if (step) setCard(card);
    const w = cv.clientWidth * dpr, hh = cv.clientHeight * dpr, sure = exact && Math.abs(exact.w - w) < 2 && Math.abs(exact.h - hh) < 2 ? exact : { w: Math.round(w), h: Math.round(hh) };
    if (cv.width !== sure.w || cv.height !== sure.h) { cv.width = sure.w; cv.height = sure.h; redraw(); }
  }
  const sizes = new ResizeObserver((list) => { const d = list[0].devicePixelContentBoxSize?.[0]; exact = d ? { w: d.inlineSize, h: d.blockSize } : null; measure(); });
  let ratioMedia: MediaQueryList | null = null;
  /** A window that moves to a screen with other pixels may keep its size, so a resize alone does not tell. */
  function watchRatio() { ratioMedia?.removeEventListener("change", measure); ratioMedia = window.matchMedia("(resolution: " + dpr + "dppx)"); ratioMedia.addEventListener("change", measure); }

  /* ---- open and close ---- */
  function close() { kit.closeModal(); }
  function cleanUp() {
    closed = true; cancelAnimationFrame(raf); letGo(); clearTimeout(idle); clearTimeout(edgeTimer);
    sizes.disconnect(); ratioMedia?.removeEventListener("change", measure); window.removeEventListener("resize", measure);
    stopFull(); kit.fullScreen.leave();
    const at = performance.now();
    kit.takeKeys((ev) => { if (ev.key === "Escape" && (ev.repeat || performance.now() - at < ESCAPE_MS)) { ev.preventDefault(); return true; } kit.takeKeys(null); return false; });
  }
  kit.openModal([cv, edges, cardStep, bar], cleanUp, "tv-mode");
  if (!cv.isConnected) return; // another dialog that may not be closed yet kept its place
  const box = cv.closest<HTMLElement>(".modal")!;
  box.id = "tvMode"; box.setAttribute("aria-label", "TV mode");
  box.removeAttribute("aria-labelledby"); // the heading belongs to the card step, which is not the whole window
  kit.takeKeys(keys);
  // The browser ends full screen itself on Escape and tells no key handler, so the end of full screen is what closes TV mode.
  // An Escape at the very start can end it before the page has heard that it began: entered covers that.
  let entered = false;
  const stopFull = kit.fullScreen.onChange((on) => { if (on) full = true; else if (full || entered) close(); });
  void kit.fullScreen.enter(box.id).then((on) => { entered = on; if (on && closed) kit.fullScreen.leave(); }); // refused: TV mode fills the window
  let lastX = -1, lastY = -1; // a browser also reports a move when only the page under a still pointer changed
  box.addEventListener("pointermove", (ev) => { if (ev.clientX !== lastX || ev.clientY !== lastY) { lastX = ev.clientX; lastY = ev.clientY; wake(); } });
  box.addEventListener("pointerdown", wake);
  box.addEventListener("wheel", (ev) => { if (!step || ev.ctrlKey) ev.preventDefault(); }, { passive: false }); // a pinch or Ctrl with the wheel would change the size of the squares
  box.addEventListener("contextmenu", (ev) => ev.preventDefault());
  window.addEventListener("resize", measure); watchRatio();
  try { sizes.observe(cv, { box: "device-pixel-content-box" }); } catch (e) { sizes.observe(cv); } // Safari knows only the box in CSS pixels
  goLevel(0); measure();
  if (scale && sameRatio(scale.dpr, dpr)) showMap(); else ask(scale ? "ratio" : "first");
}

export { CARD_MAX, CARD_MIN, clampCard, clampCentre, firstCard, mapPart, moveCentre, newStrips, openTvMode, openingCentre, originOf, readScale, sameRatio, squareSize };
export type { TvKeys };
