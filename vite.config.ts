import { defineConfig } from "vitest/config";
import { editorSections } from "./scripts/vite-sections.mjs";

// Vite builds the phase 1 editor into dist/ from the unchanged section files (stage R1.3, F2). index.html is legacy/head.html
// up to its script opener; scripts/vite-sections.mjs joins the nine sections into one module that src/editor/main.js imports.
export default defineConfig({
  plugins: [editorSections()],
  base: "./",
  build: {
    // CSS only: it keeps the inline style block of index.html byte for byte equal to head.html's. JavaScript is still minified.
    cssMinify: false,
    chunkSizeWarningLimit: 1600,
    // No module preload polyfill: the page has no dynamic import to preload, and the polyfill would add text to the bundle for nothing.
    modulePreload: { polyfill: false },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Report only: no thresholds, so a low number can never fail a build. Run it with `npm run coverage`.
    coverage: { provider: "v8", reporter: ["text-summary", "text", "html"], reportsDirectory: "coverage", include: ["src/**"] },
  },
});
