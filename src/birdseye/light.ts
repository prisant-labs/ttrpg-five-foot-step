// How torch light spreads over a level's cells: the pure part of the baked light (effects.ts draws it). No page and no WebGL, so tests/birdseye-light.test.ts can load it.
// Part of the Bird's-eye page (src/birdseye/).
import { cellOf } from "./worldstate.js";

/** edgeBlocksSight in src/core/model.ts: a grille or a portcullis lets light through closed, and a curtain stops it. An archway has no leaf here and the walker passes it (build.ts), so light does too, also when a hand-edited file marks it closed. */
export const seesThrough = (e?: Loose) => !(e && (e.type === "wall" || e.type === "secret" || (e.type === "door" && e.state !== "open" && e.variant !== "portcullis" && e.variant !== "barred" && e.variant !== "archway")));
