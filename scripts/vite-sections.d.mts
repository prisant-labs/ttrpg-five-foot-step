import type { Plugin } from "vite";
export const EDITOR_IMPORTS: Record<string, string[]>;
export const JOINED_EXPORTS: string[];
export function editorImportLines(): string;
export function joinedExportLine(): string;
export function hubText(): string;
export function editorSections(): Plugin;
