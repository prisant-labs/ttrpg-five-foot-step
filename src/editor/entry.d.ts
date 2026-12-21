// Types only: the stand-in for src/editor/entry.js, the re-export hub (stage R1.6). entry.js is empty on disk and the build fills it, so without this
// file TypeScript reads "./entry" as "not a module" (TS2306) and no converted file could import Bus, Editor, IO, TOOLS or UI from it. TypeScript
// resolves an import of "./entry" to this file before the .js beside it (spike criterion S-B10); Vite and Vitest never load a .d.ts.
// R1.5 S6 (legacy gone) deletes it together with entry.js. Until then it stays, whichever modules are converted.
import type { BusApi, EditorApi, IOApi, Tool, UIApi } from "./types";

export declare const Bus: BusApi;
export declare const Editor: EditorApi;
export declare const IO: IOApi;
export declare const TOOLS: Tool[];
export declare const UI: UIApi;
