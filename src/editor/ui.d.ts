// Types only: the stand-in for src/editor/ui.js while it is JavaScript (stage R1.6). TypeScript resolves an import of "./ui" to this file before the
// .js beside it (spike criterion S-B10), so a converted file sees the shared interfaces of ./types. Vite and Vitest never load a .d.ts.
// T9 (ui.js to .ts) deletes this file in the same pull request.
import type { UIApi } from "./types";

export declare const UI: UIApi;
