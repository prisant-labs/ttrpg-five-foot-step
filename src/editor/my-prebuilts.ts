import { Library } from "../core/library";
import type { Piece } from "../core/area";
import { edgeValid, makeLevel, setEdge } from "../core/model";
import { emptyLibrary, findPrebuilt, readLibrary, writeLibrary, type PersonalLibrary } from "../core/personal";
import type { Level } from "../core/types";
import { platform } from "../platform/index";
import { overhang } from "./area-tool";
import type { AnyPrebuilt } from "./types";

/* ======================================================================
   SECTION: MY PREBUILTS (where the browser keeps the DM's own)
   The library itself is src/core/personal.ts. Here it is read and written
   under one key. Every change reads the stored text again first, because
   another tab may have saved since, and memory follows only once the browser
   took the write. A text that cannot be read is never written over.
   ====================================================================== */

const KEY = "gridwalk.prebuilts";
type Problems = Extract<ReturnType<typeof readLibrary>, { ok: true }>["problems"];
/** What the browser holds. refused: why it could not be read as a whole, in which case the library is empty and must not be written. */
interface Shelf { library: PersonalLibrary; problems: Problems; refused: string | null }
/** loses: the write would drop prebuilts that cannot be kept, so ask first and try again with `anyway`. */
type Kept = { ok: true } | { ok: false; reason: string; loses?: boolean };

let shelf: Shelf | null = null, version = 0;

function read(): Shelf {
  const none = (refused: string | null): Shelf => ({ library: emptyLibrary(), problems: [], refused });
  let text: string | null;
  try { text = platform.prefs.get(KEY); } catch (e) { return none("This browser does not let the page keep anything."); }
  if (text === null) return none(null);
  const r = readLibrary(text);
  return r.ok ? { library: r.library, problems: r.problems, refused: null } : none(r.reason);
}
const current = (): Shelf => shelf || (shelf = read());
const reload = () => { shelf = read(); version++; };

/** Change the stored library. Nothing changes, on screen or in the browser, unless the write succeeds. */
function change(fn: (library: PersonalLibrary) => { ok: true; library: PersonalLibrary } | { ok: false; reason: string }, anyway = false): Kept {
  const now = read();
  if (now.refused) return { ok: false, reason: now.refused };
  if (!anyway && now.problems.some((p) => !p.kept)) return { ok: false, loses: true, reason: "One of your saved prebuilts is damaged and cannot be kept. If you go on, it is gone for\u00a0good." };
  const r = fn(now.library);
  if (!r.ok) return r;
  try { platform.prefs.set(KEY, writeLibrary(r.library)); } catch (e) {
    return { ok: false, reason: (e as Error)?.name === "QuotaExceededError" ? "This browser has no room left. Remove a prebuilt here or a map in Home, then try\u00a0again." : "This browser does not let the page keep\u00a0anything." };
  }
  reload();
  return { ok: true };
}

/** The level a picture of a piece is drawn from. pad: empty squares around it, for objects that stick out past it. */
function pieceLevel(p: Piece): { level: Level; pad: number } {
  const o = overhang(p), pad = Math.max(o.left, o.top, o.right, o.bottom), level = makeLevel({ width: p.w + 2 * pad, height: p.h + 2 * pad });
  p.cells.forEach((row, y) => row.forEach((c, x) => { if (c) level.cells[y + pad][x + pad] = Object.assign({}, c); }));
  for (const e of p.edges) if (edgeValid(level, e.x + pad, e.y + pad, e.side)) setEdge(level, e.x + pad, e.y + pad, e.side, e);
  p.objects.forEach((q, i) => level.objects.push(Object.assign({}, q, { id: "pf" + i, x: q.x + pad, y: q.y + pad })));
  return { level, pad };
}

const MyPrebuilts = {
  shelf: current, change, pieceLevel,
  /** Rises when the library may have changed, for whoever caches what it shows. */
  version: () => version,
  /** Library.get for a built-in prebuilt or one of the DM's own. */
  find: (id: string, rot?: number, ground?: string): AnyPrebuilt | null => findPrebuilt(current().library, id, rot, ground),
  levelOf: (pf: AnyPrebuilt): Level => (pf.piece ? pieceLevel(pf.piece).level : Library.toLevel(pf)),
  /** Another tab changed the library. */
  onChangedElsewhere: (fn: () => void) => platform.prefs.onChangedElsewhere((key) => { if (key === KEY || key === null) { reload(); fn(); } }),
};

export { MyPrebuilts };
export type { Kept };
