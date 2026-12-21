// Types only: the stand-in for src/editor/editor.js while it is JavaScript (stage R1.6). TypeScript resolves an import of "./editor" to this file before the
// .js beside it (spike criterion S-B10), so a converted file sees the shared interfaces of ./types. Vite and Vitest never load a .d.ts.
// T8 (editor.js to .ts) deletes this file in the same pull request.
import type { BusApi, EditorApi, Tool } from "./types";

export declare const Bus: BusApi;
export declare const Editor: EditorApi;
export declare const TOOLS: Tool[];
