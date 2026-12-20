// Vite plugin for the phase 1 editor (stage R1.3, F2). It joins the nine section files of legacy/ into one module, in the order of the
// cat line of scripts/build-legacy.sh, so the two builds cannot drift apart. The sections then run in one scope, exactly as in the one-file build.
// The one-file build gets its opener from legacy/head.html (its last two lines, "(() => {" and "\"use strict\";") and 08-io.js ends with "})();".
// The module supplies the opener, because index.html stops before it. The section files are not changed.
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OPEN = '(() => {\n"use strict";\n';

/** The section files, read from the cat line of scripts/build-legacy.sh. */
export function sectionFiles() {
  const line = fs.readFileSync(path.join(ROOT, "scripts/build-legacy.sh"), "utf8").split("\n").find((l) => l.startsWith("cat "));
  if (!line) throw new Error("scripts/build-legacy.sh has no cat line");
  const files = line.split(/\s+/).filter((t) => /^legacy\/\d[\w-]*\.js$/.test(t));
  if (files.length !== 9) throw new Error("expected nine section files on the cat line of scripts/build-legacy.sh, found " + files.length);
  return files;
}

/** The joined module text: the opener, then the nine sections byte for byte. */
export function joinedSections() {
  return OPEN + sectionFiles().map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")).join("");
}

// src/editor/entry.js is an empty module on disk. Its text is replaced by the joined sections as Vite loads it, so no import names a module that
// dependency-cruiser cannot resolve (npm run check:deps fails on an import of a virtual id).
const ENTRY = path.join(ROOT, "src/editor/entry.js");

export function editorSections() {
  return {
    name: "editor-sections",
    enforce: "pre",
    transform(code, id) {
      if (path.resolve(id.split("?")[0]) !== ENTRY) return null;
      for (const f of sectionFiles()) this.addWatchFile(path.join(ROOT, f));
      return { code: joinedSections(), map: null };
    },
  };
}
