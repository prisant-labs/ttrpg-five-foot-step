# Build plans

Plans for work that the owner has approved and that is ready to build. A plan says what to build, where the code goes, how to check it, and what done looks like. The backlog in [docs/BACKLOG.md](../BACKLOG.md) holds the order; each plan's issue holds the checklist. When a plan's work ships, keep the plan here as a record and mark it shipped at the top.

| Plan | Backlog row | Issue | Size |
|---|---|---|---|
| [The Measure tool](2026-12-10-measure-tool.md) | 1 | [#58](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/58) | S |
| [The Erase tool](2026-12-10-erase-tool.md) | 2 | [#59](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/59) | M |
| [Reorganise the editor's menus: options on the map](2026-12-10-menu-reorganisation.md) | 3 | [#61](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/61) | L |

## Building the next release

The owner wants these three plans, and the updated "Pick a setting" screen, built and released together. Each step below is its own pull request, merged through the solo-repo merge check before the next starts.

1. **The "Pick a setting" screen**, [PR #57](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/57). It is built. Its only failing check is the `a1-picker.png` reference screenshot, because the picker's look changed on purpose (3% of pixels differ). Refresh that reference from the PR's CI artifact with `npm run screenshots:accept -- <folder>`, look at it, push, and merge.
2. **Measure** ([plan](2026-12-10-measure-tool.md)).
3. **Erase** ([plan](2026-12-10-erase-tool.md)).
4. **The menu reorganisation**, in its seven slices ([plan](2026-12-10-menu-reorganisation.md)). Slice 5, the nine-tool grid, needs steps 2 and 3. Slice 7, the Bird's-eye bar, may move to a later release if it grows.
5. **Prepare the release** by following steps 1 to 3 of [docs/RELEASING.md](../RELEASING.md). The release adds tools, so the version rises from 0.2.0 to **0.3.0**. Then stop. The tag, the GitHub release and the site publish each need the owner's yes, given in that session. Running `/plab-ship --release` counts as that yes for one run.

Order matters in two places. Merge #57 first, because every later step changes the same reference screenshots. Refresh references once per pull request, from that pull request's own CI run, and never from Windows or macOS.
