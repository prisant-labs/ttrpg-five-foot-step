// Types only: the stand-in for src/editor/io.js while it is JavaScript (stage R1.6). TypeScript resolves an import of "./io" to this file before the
// .js beside it (spike criterion S-B10), so a converted file sees the shared interfaces of ./types. Vite and Vitest never load a .d.ts.
// T5 (io.js to .ts) deletes this file in the same pull request.
import type { IOApi, SavedState } from "./types";

export declare const IO: IOApi;
export declare function start(saved?: SavedState): void;
