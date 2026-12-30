import { Generators } from "../core/generators";
import type { GridMap, LinkParams } from "../core/types";

/* ======================================================================
   SECTION: SEEDS
   The seeds that the editor makes, and which seeds get open rooms.
   Since open rooms (core/open-rooms.ts) a new map keeps the way into its
   rooms clear. An old seed must still give the map it always gave. A seed
   does not say how old it is, but its form does: the editor's own seeds
   were a number up to version 0.9, then eight letters and digits, and are
   nine since open rooms.
   ====================================================================== */

/** Letters and digits without the pairs that look alike. */
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789", LENGTH = 9;
/** A seed that the editor made before open rooms. Never let a new seed take this form. */
const OLD_SEED = /^(?:\d{1,6}|[a-hjkmnp-z2-9]{8})$/;

/** A seed for a new map, when the DM types none. A link for players holds a floor plan, and a short seed can be found by making maps until one
    fits that plan. A seed that a person types is used as typed. */
const randomSeed = () => Array.from({ length: LENGTH }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");

/** Whether a layout from this seed gets open rooms. A seed in the old form keeps the map it always gave, and any other seed gets them. open is the
    open map, for a new layout in its place: with the map's own seed, the layout is made as that map was. made: what the open map was made with,
    when that is known. When it is not, a room that the generator's own furniture still closes off says that the map is an old one. */
function wantsOpenRooms(seed: string, open?: GridMap, made?: LinkParams | null): boolean {
  if (OLD_SEED.test(seed)) return false;
  if (!open || open.seed !== seed) return true;
  if (made && made.seed === seed && made.settingId === open.settingId) return !!made.openRooms;
  return !Generators.hasShutRooms(open);
}

export { OLD_SEED, randomSeed, wantsOpenRooms };
