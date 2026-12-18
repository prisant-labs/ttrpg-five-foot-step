# R2.0 (start line): workflow outline

Plan: [stage R2.0](../../2026-12-18-accounts.md#r20-start-line). Shared rules: [README.md](../../2026-12-13-modernization-run/workflows/README.md).

This is the re-plan gate for Run 2. Sections 2.3 and 3 of the plan were written before Run 1 existed. This stage checks them against what Run 1 built.

## Shape

Two agents in parallel, then the orchestrator's gate. One invocation.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Scout | haiku | low | 1 | Measure, and compare the plan with the code |
| Implementer | sonnet | medium | 1 | The prototype round for the account screens |

## Brief text

**Scout.**
- GOAL: Facts the rest of Run 2 depends on.
- WHAT TO DO:
  1. Read `src/platform/types.ts`. List which methods the plan's sections 2.3 and 3 need that the interface lacks.
  2. Run `supabase --version`. If the CLI is missing, report the install command from its current documentation and stop this item.
  3. Run `supabase init` in a scratch folder outside the repository, then `supabase start`, on Podman. Report whether the stack starts, how long it takes, and the exact error if it does not. Then `supabase stop`.
  4. Generate the largest map the editor can make: the largest size, every level, the densest setting. Report its canonical JSON size in bytes. Report the sizes of the fifteen fixture maps.
  5. Confirm that `gridwalk.autosave.v1` is still the one autosave key.
  6. Request the live site over `http://` and report the status and any redirect. Report `https_enforced` from the repository's Pages settings.
- RULES: Fetch the Supabase CLI's current documentation through Context7 before running a command. Do not create a Supabase project. Do not log in to Supabase.
- WHAT TO RETURN: One short paragraph per item, with commands and output lines.

**Implementer.**
- GOAL: One prototype round that shows the owner the new screens before any is built: the "My maps" list, a starred map, a favorite object sorting first, the sign-in window with the code field first, the account menu, the share window for a saved map, a shared map opened read-only, and the conflict notice.
- WHAT TO DO: Build `_local/designs/<date>-accounts/round-1.html`. Draw each screen inside a real screenshot of the editor, so sizes and colours are true. For each screen that has a choice, show the options side by side, in plain words: what the DM sees today, and what they would see with each option. Put the recommendation first.
- RULES: Put `<meta name="doc-kind" content="decision-walkthrough">` in the head. No one-word last lines. A selected item is shown by a fill, an outline or brass text, never by a stripe on its left edge. This page is a mock; write no product code.

## The orchestrator's gate

1. Run 1 is released. If not, stop.
2. Record the owner's answers to OD-1 (run shape), OD-5 (email provider), OD-6 (free-tier ceiling), OD-13 (second taste stop), OD-15 (custom sign-in domain), OD-16 (the editor's address) and OD-17 (email code or link). Without an answer to OD-16, stop.
3. Walk the owner's setup checklist. For each missing step, write "built, not proven" beside the proofs it removes.
4. If the scout found gaps in the platform interface, the first pull request of R2.1 closes them.
5. Pin the Supabase CLI version in the state file.
6. Set the map size limit to four times the measured largest map.
7. If sections 2.3 or 3 need more than corrections, stop and report.
8. If the live site does not redirect `http://` to `https://`, mark real sign-in "built, not proven", and do not try the `accounts` override on the live site.

## Budget

Two agents. Two to four hours.
