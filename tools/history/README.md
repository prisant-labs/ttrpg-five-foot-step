# The history page

The page at https://projects.prisantlabs.com/ttrpg-five-foot-step/history/ tells how Five Foot Step was built. It lives on this branch, beside Labs, because the main site is built from the latest release. Here it can change without a new release.

| Path | What it is |
|---|---|
| `tools/history/data.mjs` | Every word, date and number on the page |
| `tools/history/template.html` | The layout, the styles and the fixed text |
| `tools/history/build.mjs` | Makes `history/index.html` from the two files above |
| `history/` | What the website serves. Do not edit `index.html` by hand |

## Adding a release

1. Add the release to Labs first, as the README of this branch says. The page links to it, and the script stops if it is missing.
2. Put a picture in `history/pictures/`, named `v<version>.webp`, 1280 by 800 pixels. A release may leave out `picture`.
3. In `data.mjs`, add one entry at the end of `releases`. Copy the one before it and change every field. `published` is the time from `gh release view v<version> --json publishedAt`.
4. Set `updated` to today, and bring `merges` up to date with this command. It counts pull requests for each Pacific day:

   ```
   gh pr list --state merged --limit 1000 --json mergedAt --jq '.[].mergedAt' | node -e "const c={};require('fs').readFileSync(0,'utf8').trim().split('\n').forEach(t=>{const d=new Date(t).toLocaleDateString('en-CA',{timeZone:'America/Los_Angeles'});c[d]=(c[d]||0)+1});console.log(Object.fromEntries(Object.entries(c).sort()))"
   ```

   The number for `prs` is how many of those pull requests are in the new tag and not in the one before it.
5. Read `today` and `technology`, and correct what the release changed.
6. Run `node tools/history/build.mjs`. Open `history/index.html` with a double-click, and look at it narrow and wide. The links to the editor and to Labs work only on the website.
7. Commit and push, and then start the workflow with `gh workflow run pages.yml --ref main`. A push and a publish both need the owner's yes.

## What stays out

This branch is public. Write new sentences, and never copy from private notes or session logs. Leave out names of people, folder paths, costs, private projects, and faults that are not repaired yet.
