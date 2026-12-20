import type { Plugin } from "vite";
export const CORE_IMPORTS: Record<string, string[]>;
export const EDITOR_IMPORTS: Record<string, string[]>;
export function sectionFiles(): string[];
export function coreImportLines(): string;
export function editorImportLines(): string;
export function joinedSections(): string;
export function editorSections(): Plugin;
