# Build plans

Plans for work that the owner has approved and that is ready to build. A plan marked **proposed** is written but waits for the owner's yes; nothing in it is scheduled. A plan says what to build, where the code goes, how to check it, and what done looks like. The backlog in [docs/BACKLOG.md](../BACKLOG.md) holds the order; each plan's issue holds the checklist. When a plan's work ships, keep the plan here as a record and mark it shipped at the top.

| Plan | Backlog row | Issue | Size |
|---|---|---|---|
| [The Measure tool](2026-12-10-measure-tool.md) | Done | [#58](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/58) | S |
| [The Erase tool](2026-12-10-erase-tool.md) | Done | [#59](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/59) | M |
| [Reorganise the editor's menus: options on the map](2026-12-10-menu-reorganisation.md) | Done | [#61](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/61) | L |
| [Picker, map bar, wall cards, library and Share](2026-12-11-picker-display-share.md) | Owner request, 2026-12-11 | none | M |
| [The rail layout](2026-12-11-rail-layout.md) | Done | [#83](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/83) | L |
| [Art and content run](2026-12-12-art-content-run.md) | Rows 5 to 7, 10, 11, 14 to 19, 21 and 29 to 37 | [#103](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/103), tracking | One long session |
| [Rotate badge on a just-placed object](2026-12-12-rotate-badge.md) | Done, built in [PR #148 (rotate badge)](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/148) | none | S |
| [Modernization run: typed modules and a desktop app](2026-12-13-modernization-run.md) | Run 1 (stages R1.0 to R1.11) shipped as version 0.7.0 on 2026-12-21. Run 3 (the desktop app) is not approved. | [#203](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/203), tracking for Run 1; [#308](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/308), Run 3 | Two long runs. Run 1 is done, and [START-HERE.md](2026-12-13-modernization-run/START-HERE.md) is its record. |
| [Accounts: sign-in, cloud save, share links and favorites](2026-12-18-accounts.md) | Proposed, not approved; the owner has decisions to make first | [#307 (accounts)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/307), a proposed record that starts nothing | One long run. The modernized editor is released (version 0.7.0), so it waits only for the owner's decisions and approval. |

## Building release 0.3.0 (finished)

Release 0.3.0 is tagged and published, and every step below is done. Do not repeat step 5. The next release follows [docs/RELEASING.md](../RELEASING.md).

The owner wants these three plans, and the updated "Pick a setting" screen, built and released together. Each step below is its own pull request, merged through the solo-repo merge check before the next starts.

1. **The "Pick a setting" screen**, [PR #57](https://github.com/prisant-labs/ttrpg-five-foot-step/pull/57). Merged.
2. **Measure** ([plan](2026-12-10-measure-tool.md)). Merged.
3. **Erase** ([plan](2026-12-10-erase-tool.md)). Merged.
4. **The menu reorganisation**, in its seven slices ([plan](2026-12-10-menu-reorganisation.md)). All seven merged on 2026-12-11; slice 7 did not need to wait.
5. **Prepare the release** by following steps 1 to 3 of [docs/RELEASING.md](../RELEASING.md). The release adds tools, so the version rises from 0.2.0 to **0.3.0**. Then stop. The tag, the GitHub release and the site publish each need the owner's yes, given in that session. Running `/plab-ship --release` counts as that yes for one run.

Order matters in two places. Merge #57 first, because every later step changes the same reference screenshots. Refresh references once per pull request, from that pull request's own CI run, and never from Windows or macOS.
