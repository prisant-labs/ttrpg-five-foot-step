#!/bin/sh
# Turns docs/BACKLOG.md into GitHub issues. Run once, from the repo root, after `gh repo create`.
# Needs the GitHub CLI, signed in. Not yet run against a real repo: read the output.
set -e
cd "$(dirname "$0")/.."
gh repo view >/dev/null || { echo "No GitHub repo here yet. Run gh repo create first."; exit 1; }

for label in "phase 1" "phase 2" planning prototypes schema quality generators infra; do
  gh label create "$label" --color BFD4F2 2>/dev/null || true
done

# Table rows look like: | 3 | Title | M | area | Why |
grep -E '^\| *[0-9]+ *\|' docs/BACKLOG.md | while IFS='|' read -r _ num title size area why _; do
  trim() { echo "$1" | sed 's/^ *//; s/ *$//'; }
  title=$(trim "$title"); size=$(trim "$size"); area=$(trim "$area"); why=$(trim "$why")
  echo "Creating: $title"
  gh issue create --title "$title" --label "$area" \
    --body "$why

Size: $size (S is an hour or two with Claude Code, M is a day, L is several days).
From docs/BACKLOG.md, item $(trim "$num")."
done
