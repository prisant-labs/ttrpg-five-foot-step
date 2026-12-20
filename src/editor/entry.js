// The entry point of the phase 1 editor built by Vite. index.html loads this file. It is not named main.js: tests/section-deps/audit.ts reserves src/editor/main.js for the bootstrap that R1.5 moves out of 08-io.js, and fails while that file exists beside a joined 08-io.js.
// The nine files of legacy/ joined into one module by scripts/vite-sections.mjs, in the order of
// the cat line of scripts/build-legacy.sh, inside the same "(() => { "use strict"; ... })();" wrapper the one-file build has.
// scripts/vite-sections.mjs replaces this file's text with them as Vite loads it, so the file itself holds no code.
