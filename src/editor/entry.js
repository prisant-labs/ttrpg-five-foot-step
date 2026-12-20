// The entry point of the phase 1 editor built by Vite. index.html loads this file. It is not named main.js: tests/section-deps/audit.ts reserves src/editor/main.js for the bootstrap that R1.5 moves out of 08-io.js, and fails while that file exists beside a joined 08-io.js.
// The five editor files of legacy/ (03, 04, 05, 07 and 08) joined into one module by scripts/vite-sections.mjs, in the order set there, inside a
// "(() => { "use strict"; ... })();" wrapper, after the import lines for the names they use from src/core/.
// scripts/vite-sections.mjs replaces this file's text with them as Vite loads it, so the file itself holds no code.
