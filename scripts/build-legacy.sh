#!/bin/sh
# Rebuilds the phase 1 single-file editor from legacy/ into dist-legacy/gridwalk.html
set -e
cd "$(dirname "$0")/.."
mkdir -p dist-legacy
cat legacy/head.html legacy/01-model.js legacy/01b-library.js legacy/02-history.js legacy/03-editor.js legacy/04-render2d.js legacy/05-raycaster.js legacy/06-generators.js legacy/07-ui.js legacy/08-io.js legacy/foot.html > dist-legacy/gridwalk.html

# Size budget. The editor is one file that a DM saves and opens offline, so it must stay small.
# It was 510,172 bytes at v0.1.0. The limit was 750,000 bytes until 2026-12-12, when the owner
# raised it to 1,500,000 after measuring load time. Raising the limit is a deliberate decision:
# change it here, say why in the pull request, and add a "For developers" line to CHANGELOG.md.
LIMIT=1500000
SIZE=$(wc -c < dist-legacy/gridwalk.html | tr -d ' ')
echo "dist-legacy/gridwalk.html: $SIZE bytes (budget $LIMIT)"
if [ "$SIZE" -gt "$LIMIT" ]; then
  echo "FAILED: the single-file editor is over its size budget by $((SIZE - LIMIT)) bytes." >&2
  echo "Shrink what you added, or raise LIMIT in scripts/build-legacy.sh on purpose (see docs/TESTING.md)." >&2
  exit 1
fi
