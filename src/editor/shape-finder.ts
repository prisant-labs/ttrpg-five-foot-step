import { Generators } from "../core/generators";
import { SHAPE_COUNT, openWays, shapePick, type LevelShape, type ShapeId } from "../core/shapes";
import { Render2D } from "./render2d";
import type { GenOptions, GridMap } from "../core/types";

/* ======================================================================
   SECTION: TWELVE MAPS BY SHAPE (issue 405)
   In the New map window the DM asks for a shape, and pictures of maps
   that have it appear as they are found. The counting and the choice are
   in core/shapes.ts. This file makes seeds into maps and draws them.
   Nothing here is kept: not the shape, and not a seed. A seed reaches the
   map only when its picture is clicked, as a typed seed does.
   ====================================================================== */

/** What the finder borrows from the New map window. */
interface FinderKit {
  h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Record<string, unknown> | null, ...kids: unknown[]): HTMLElementTagNameMap[K];
  /** A fresh random seed, made as for any new map. */
  newSeed(): string;
  /** What the window would make now. */
  request(): { settingId: string; opts: GenOptions; styleId: string };
  /** Make the map of this seed, with what the window holds now. */
  pick(seed: string): void;
  /** Back to the list of settings. */
  leave(): void;
}

/** A picture's side in pixels, how long one turn of the search may take, and how long typing a size waits before the search starts again. */
const PICTURE = 420, SLICE_MS = 24, TYPING_MS = 300;
/** The largest width and height of a new map, as the New map window allows. */
const MAX_SIDE = 100;
const ACCENT = "#ff1f6b";

const SHAPES: { id: ShapeId; name: string; key: string }[] = [
  { id: "hub", name: "A main room with many ways in", key: "The outline is the main room. A filled dot is a way in, and a hollow dot is a secret\u00a0door." },
  { id: "long", name: "A long walk to the farthest room", key: "The line is the walk, from the hollow dot where the party starts to the filled dot in the farthest\u00a0room." },
];

/** Keep the last two words of a text on one line, so that no line ends up with one word. Firefox has no text-wrap: pretty. */
const tie = (text: string) => text.replace(/ (\S+)$/, "\u00a0$1");

/** The few words under a picture: why this map fits. */
function why(shape: ShapeId, m: LevelShape): string {
  if (shape === "long") return tie(m.walk + " squares of walking to the farthest room" + (m.locked ? ", past " + m.locked + (m.locked === 1 ? " locked door" : " locked doors") : ""));
  const secrets = m.ways.length - openWays(m);
  const room = (/^(8|11|18|8\d)$/.test(String(m.hall.w)) ? "an " : "a ") + m.hall.w + " by " + m.hall.h + " room";
  return tie(openWays(m) + " ways into " + room.replace(/ /g, "\u00a0") + (secrets ? ", and " + (secrets === 1 ? "a secret door" : secrets + " secret doors") : "")); // the room's size stays on one line
}

/** How much larger or smaller than usual to draw the marks. A picture is shown with its longer side filling the box, so that side counts; on a
    very narrow map a dot still fits across the shorter side. */
const markScale = (width: number, height: number) => Math.min(Math.max(width, height) / PICTURE, Math.min(width, height) / 24);

/** The mark that shows why a map fits, drawn on its picture. z: pixels to a square. */
function mark(c: CanvasRenderingContext2D, shape: ShapeId, m: LevelShape, z: number, u: number) {
  const line = (wide: number, path: () => void) => {
    c.lineJoin = c.lineCap = "round"; c.setLineDash([]);
    for (const [colour, width] of [["#fff", wide + 4], [ACCENT, wide]] as const) { c.strokeStyle = colour; c.lineWidth = width * u; path(); c.stroke(); }
  };
  const dot = (x: number, y: number, filled: boolean) => {
    c.beginPath(); c.arc(x, y, 10 * u, 0, Math.PI * 2);
    c.fillStyle = filled ? ACCENT : "#fff"; c.fill();
    c.strokeStyle = filled ? "#fff" : ACCENT; c.lineWidth = 4 * u; c.stroke();
  };
  if (shape === "hub") {
    line(5, () => { c.beginPath(); c.rect(m.hall.x * z, m.hall.y * z, m.hall.w * z, m.hall.h * z); });
    for (const way of m.ways) {
      const at = way.doors.map((d) => (d.side === "n" ? [d.x + 0.5, d.y] : [d.x, d.y + 0.5]));
      dot((at.reduce((sum, p) => sum + p[0], 0) / at.length) * z, (at.reduce((sum, p) => sum + p[1], 0) / at.length) * z, !way.secret);
    }
    return;
  }
  const points = m.route.map((s) => [(s.x + 0.5) * z, (s.y + 0.5) * z]);
  line(5, () => { c.beginPath(); points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); });
  dot(points[0][0], points[0][1], false);
  dot(points[points.length - 1][0], points[points.length - 1][1], true);
}

function picture(map: GridMap, shape: ShapeId, m: LevelShape, styleId: string): HTMLCanvasElement {
  const L = map.levels[0], margin = Render2D.STYLES[styleId]?.sketch ? 1 : 0; // Parchment draws a square of paper round the map
  const z = Math.max(2, Math.floor(PICTURE / (Math.max(L.width, L.height) + margin * 2)));
  const cv = Render2D.renderToCanvas(map, L, z, { styleId, showGrid: false, labels: false });
  const c = cv.getContext("2d")!;
  c.setTransform(1, 0, 0, 1, margin * z, margin * z); c.globalAlpha = 1; c.globalCompositeOperation = "source-over"; c.shadowColor = "transparent";
  mark(c, shape, m, z, markScale(cv.width, cv.height));
  return cv;
}

/** What to say when a search ends with no map. It names what helps: never a larger map than the largest, or when furniture is the trouble. */
function nothing(furniture: boolean, { width = 0, height = 0, density }: GenOptions): string {
  if (furniture) return "Furniture closes off a room on most maps of this size, so no map was found. Try " + (density === "sparse" ? "a smaller map." : "fewer objects or a smaller map.");
  return "No map of this shape was found at this size. Try a " + (width < MAX_SIDE || height < MAX_SIDE ? "larger" : "smaller") + " map.";
}

function shapeFinder(kit: FinderKit) {
  const { h } = kit;
  let shape: ShapeId | null = null, job = 0, timer = 0, asked = "";

  const title = h("h2", { class: "shape-title", id: "shape-title", text: "Choose a shape" });
  const back = h("button", { class: "btn small", type: "button", id: "shape-back", text: "Back to settings", onclick: () => kit.leave() });
  const choices = SHAPES.map((s) => h("button", { class: "btn shape-choice", type: "button", "data-shape": s.id, "aria-pressed": "false", text: tie(s.name), onclick: () => choose(s.id) }));
  const key = h("p", { class: "shape-key" });
  const status = h("p", { class: "shape-status", id: "shape-status", role: "status" });
  const more = h("button", { class: "btn small", type: "button", id: "shape-more", text: "Twelve others", onclick: () => search() });
  const grid = h("ul", { class: "shape-grid", "aria-label": "Maps that fit" });
  const el = h("section", { class: "shape-finds", "aria-labelledby": "shape-title" },
    h("div", { class: "shape-head" }, title, back),
    h("div", { class: "shape-choices", role: "group", "aria-labelledby": "shape-title" }, choices),
    key,
    h("div", { class: "shape-bar" }, status, more),
    grid);

  /** End the search that is running, and any that waits to start. */
  function stop() { job++; window.clearTimeout(timer); }
  /** Take the pictures away, and give their memory back at once. */
  function clear() {
    grid.querySelectorAll("canvas").forEach((cv) => { cv.width = cv.height = 0; });
    grid.replaceChildren();
  }
  const say = (text: string) => { status.textContent = tie(text); };

  function choose(id: ShapeId | null) {
    shape = id;
    for (const b of choices) b.setAttribute("aria-pressed", b.dataset.shape === id ? "true" : "false");
    const s = SHAPES.find((q) => q.id === id);
    key.textContent = s ? s.key : "";
    key.hidden = more.hidden = !s;
    search();
  }

  function search() {
    stop(); clear();
    asked = JSON.stringify(kit.request());
    if (!shape) { say("Twelve maps of that shape appear here, and a click on one makes it."); return; }
    const mine = job, wanted = shape, { settingId, opts, styleId } = kit.request(), pick = shapePick<string>(wanted);
    const found: ReturnType<typeof pick.add> = [];
    let shown = 0;
    say("Looking for maps. A click on any picture makes that map.");
    const slice = () => {
      if (mine !== job || !el.isConnected) return;
      const until = performance.now() + SLICE_MS;
      do {
        const next = found.shift();
        if (next) { // one picture, drawn from its seed
          const seed = next.item, cv = picture(Generators.newMap(settingId, seed, opts), wanted, next.m, styleId), words = why(wanted, next.m);
          cv.setAttribute("aria-hidden", "true");
          grid.append(h("li", {}, h("button", { class: "shape-card", type: "button", "data-seed": seed, "aria-label": "Map " + ++shown + ". " + words, onclick: () => kit.pick(seed) },
            cv, h("span", { class: "shape-why", text: words }))));
        } else if (!pick.done) {
          const seed = kit.newSeed();
          found.push(...pick.add(Generators.newMap(settingId, seed, opts).levels[0], seed));
        } else {
          say(shown >= SHAPE_COUNT ? "Twelve maps found. A click on one makes it."
            : shown === 0 ? nothing(pick.furniture, opts)
              : (shown === 1 ? "Only one map of this shape was found" : "Only " + shown + " maps of this shape were found") + " at this size. A click on one makes it."
                + (pick.furniture && opts.density !== "sparse" ? " With fewer objects there are more." : ""));
          return;
        }
      } while (performance.now() < until);
      timer = window.setTimeout(slice, 0);
    };
    timer = window.setTimeout(slice, 0);
  }

  return {
    el,
    shape: () => shape,
    choose,
    /** The window's size, objects or hazards may have changed. When they have, the pictures go at once and the search starts again. */
    changed() {
      const now = JSON.stringify(kit.request());
      if (!shape || now === asked) return;
      stop(); clear(); asked = now;
      say("Looking for maps. A click on any picture makes that map.");
      timer = window.setTimeout(search, TYPING_MS);
    },
    stop() { stop(); clear(); },
  };
}

export { shapeFinder };
