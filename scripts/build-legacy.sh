#!/bin/sh
# Rebuilds the phase 1 single-file editor from legacy/ into dist-legacy/gridwalk.html
set -e
cd "$(dirname "$0")/.."
mkdir -p dist-legacy
cat legacy/head.html legacy/01-model.js legacy/01b-library.js legacy/02-history.js legacy/03-editor.js legacy/04-render2d.js legacy/05-raycaster.js legacy/06-generators.js legacy/07-ui.js legacy/08-io.js > dist-legacy/gridwalk.html
wc -c dist-legacy/gridwalk.html
