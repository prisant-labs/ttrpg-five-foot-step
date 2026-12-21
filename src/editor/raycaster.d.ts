// Types only: the stand-in for src/editor/raycaster.js while it is JavaScript (stage R1.6). TypeScript resolves an import of "./raycaster" to this file before the
// .js beside it (spike criterion S-B10), so a converted file sees the shared interfaces of ./types. Vite and Vitest never load a .d.ts.
// T7 (raycaster.js to .ts) deletes this file in the same pull request.
import type { RaycasterApi } from "./types";

export declare const Raycaster: RaycasterApi;
