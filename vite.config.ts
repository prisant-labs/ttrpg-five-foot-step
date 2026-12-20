import { defineConfig } from "vitest/config";
import { editorSections } from "./scripts/vite-sections.mjs";

// Vite builds the phase 1 editor into dist/ (stage R1.3, F2). index.html is the page
// shell; scripts/vite-sections.mjs joins the five legacy/ sections into one module (importing the four src/core/ modules) that src/editor/entry.js loads.
export default defineConfig({
  plugins: [editorSections()],
  base: "./",
  build: {
    // CSS only: it keeps the inline style block of index.html as it is written. JavaScript is still minified.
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
