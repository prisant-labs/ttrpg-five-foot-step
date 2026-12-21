// Types only: the stand-in for src/editor/render2d.js while it is JavaScript (stage R1.6). TypeScript resolves an import of "./render2d" to this file before the
// .js beside it (spike criterion S-B10), so a converted file sees the shared interfaces of ./types. Vite and Vitest never load a .d.ts.
// T6 (render2d.js to .ts) deletes this file in the same pull request.
import type { Render2DApi } from "./types";

export declare const Render2D: Render2DApi;
