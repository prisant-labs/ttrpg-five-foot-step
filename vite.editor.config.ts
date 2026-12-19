// SPIKE ONLY (branch spike/modernization-build-a, never merged). Builds the phase 1 editor with Vite from the unchanged
// legacy/head.html and the legacy/*.js sections, in the order scripts/build-legacy.sh joins them.
// Build step 1 (default): all nine sections are joined into one module by this small plugin.
// Build step 2 (EDITOR_STEP=2, added for criterion S-B2): see the S-B2 commit.
import { defineConfig, type Plugin } from "vite";
import fs from "node:fs";
import path from "node:path";

const ROOT = import.meta.dirname;
const MAIN_ID = "virtual:editor-main";
const OPEN = '<script>\n(() => {\n"use strict";\n';
const legacy = (f: string) => fs.readFileSync(path.resolve(ROOT, "legacy", f), "utf8");

// The order of the sections is read from the cat line of scripts/build-legacy.sh, so the two builds cannot drift apart.
const sectionFiles = (): string[] => {
  const cat = fs.readFileSync(path.resolve(ROOT, "scripts/build-legacy.sh"), "utf8").split("\n").find((l) => l.startsWith("cat "));
  if (!cat) throw new Error("no cat line in scripts/build-legacy.sh");
  return cat.split(/\s+/).filter((t) => /^legacy\/\d.*\.js$/.test(t)).map((t) => t.slice("legacy/".length));
};
// 08-io.js ends the IIFE that head.html opens. foot.html then closes the script, body and html.
const joined = (files: string[]) => files.map(legacy).join("");

function editorPlugin(): Plugin {
  return {
    name: "editor-sections",
    resolveId(id) {
      return id === MAIN_ID ? "\0" + id : null;
    },
    load(id) {
      if (id === "\0" + MAIN_ID) return '(() => {\n"use strict";\n' + joined(sectionFiles());
      return null;
    },
    transformIndexHtml: {
      order: "pre",
      handler() {
        const head = legacy("head.html");
        const i = head.lastIndexOf(OPEN);
        if (i < 0) throw new Error("head.html does not end with the script opener");
        const foot = legacy("foot.html");
        const tail = foot.slice(foot.indexOf("</script>") + "</script>".length); // "\n</body>\n</html>\n"
        return head.slice(0, i) + '<script type="module">import "' + MAIN_ID + '";</script>' + tail;
      },
    },
  };
}

export default defineConfig({
  root: path.resolve(ROOT, "trial-editor"),
  base: "./",
  plugins: [editorPlugin()],
  // cssMinify off keeps head.html's inline <style> block byte for byte (criterion S-B4).
  build: { outDir: path.resolve(ROOT, process.env.OUT || "dist-vite"), emptyOutDir: true, cssMinify: false, chunkSizeWarningLimit: 1600 },
});
