#!/bin/sh
# Turns docs/BACKLOG.md into GitHub issues, for a repo that has none yet.
# Needs the GitHub CLI, signed in.
set -e
cd "$(dirname "$0")/.."
gh repo view >/dev/null || { echo "No GitHub repo here yet. Run gh repo create first."; exit 1; }
# The backlog's issues were created on 2026-12-10, one per row. Running this again would duplicate
# them, so it stops when the repo has any issue. For a new row, run `gh issue create` by hand with
# the area, size and priority labels that docs/BACKLOG.md describes, and add the link to the row.
if [ -n "$(gh issue list --state all --limit 1 --json number --jq '.[].number')" ]; then
  echo "This repo already has issues; not creating any. See docs/BACKLOG.md."; exit 1
fi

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
