import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

// Vite builds the phase 1 editor into dist/ (stage R1.3, F2). index.html is the page
// shell and loads src/editor/main.ts, which imports the editor modules directly (no plugin since R1.5 S6).
// The app version for the platform layer (src/platform/web-misc.ts, AppFacts.version), read from package.json when a build or a test run starts.
const { version } = JSON.parse(readFileSync(resolve(import.meta.dirname, "package.json"), "utf8")) as { version: string };

// The platform adapter this build carries (src/platform/index.ts): "web", or "desktop" for the stub of the desktop app (Run 3, not approved).
// Set FFS_TARGET=desktop to build the stub; any other value, or none, builds the web app.
const target = process.env.FFS_TARGET === "desktop" ? "desktop" : "web";

export default defineConfig({
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(version), __FFS_TARGET__: JSON.stringify(target) },
  // Two pages: the editor (index.html) and the Bird's-eye view (birdseye/index.html, built from src/birdseye/, stage R1.8 BE1). Vite 8 takes a list of
  // html files in the top-level `input` option (build.rolldownOptions.input would override it for the build only), and writes birdseye/index.html under dist/.
  input: {
    index: resolve(import.meta.dirname, "index.html"),
    birdseye: resolve(import.meta.dirname, "birdseye/index.html"),
  },
  build: {
    // CSS only: it keeps the inline style block of index.html as it is written. JavaScript is still minified.
    cssMinify: false,
    chunkSizeWarningLimit: 1600,
    // No module preload polyfill: the page has no dynamic import to preload, and the polyfill would add text to the bundle for nothing.
    modulePreload: { polyfill: false },
  },
  // The town editor (town/index.html, a beta that nothing links to) is a third page, built in a pass of its own after the other two and into the same dist/.
  // In one pass, Vite moves code that pages share into files of their own, so a change to the town page could change the battle map editor's files.
  // Apart, it cannot. `npm run dev` serves all three pages without any of this.
  // Every script of the town begins with "town-", because scripts/build-site.mjs leaves the town out of the website by that name.
  environments: {
    town: {
      consumer: "client",
      build: { outDir: "dist", emptyOutDir: false, copyPublicDir: false, rolldownOptions: { input: { town: resolve(import.meta.dirname, "town/index.html") }, output: { chunkFileNames: "assets/town-[name]-[hash].js" } } },
    },
  },
  builder: {
    // The order matters: the first pass empties dist/.
    async buildApp(builder) { for (const name of ["client", "town"]) await builder.build(builder.environments[name]); },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    // Report only: no thresholds, so a low number can never fail a build. Run it with `npm run coverage`.
    coverage: { provider: "v8", reporter: ["text-summary", "text", "html"], reportsDirectory: "coverage", include: ["src/**"] },
  },
});
