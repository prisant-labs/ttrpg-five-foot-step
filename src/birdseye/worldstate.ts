// The world that is open, and its cell helpers.
// Part of the Bird's-eye page (src/birdseye/). Lifted from the one-script page prototypes/spike3d/index.html in R1.8 BE1; its code is the same apart from the import and export lines, the shared context S and the lines that S replaces.
import { S } from "./context.js";

/* ---------------- build a map ---------------- */
S.world = null; // { map, levels:[{L, group, ceiling, y, nav, doors, lights}], root }
export const cellOf = (L?: Loose, x?: Loose, y?: Loose) => (x >= 0 && y >= 0 && x < L.width && y < L.height ? L.cells[y][x] : null);
export const effSize = (o?: Loose) => (o.rotation % 180 ? [o.h, o.w] : [o.w, o.h]);
