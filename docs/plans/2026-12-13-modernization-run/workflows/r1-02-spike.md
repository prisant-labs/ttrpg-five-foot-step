# R1.2 (spike): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Plan: [stage R1.2](../../2026-12-13-modernization-run.md#r12-spike-a-throwaway-trial-of-the-vite-build-and-a-desktop-shell). Shared rules: [README.md](README.md).

## Shape

Two implementers in parallel, a verifier on each, then one judge. One invocation, five agents. The barrier before the judge is deliberate: the verdict needs both halves.

```js
export const meta = {
  name: 'r1-02-spike',
  description: 'Throwaway trial of the Vite build and a desktop shell, judged against fixed criteria',
  phases: [{ title: 'Trial' }, { title: 'Re-run' }, { title: 'Verdict' }],
}
const halves = await pipeline(
  [args.buildHalf, args.shellHalf],
  h => agent(h.brief, { label: `trial:${h.id}`, phase: 'Trial', model: 'sonnet', effort: 'medium', isolation: 'worktree', schema: TRIAL }),
  (trial, h) => agent(h.rerunBrief + '\n\nCommands and claimed results:\n' + JSON.stringify(trial.criteria), {
    label: `rerun:${h.id}`, phase: 'Re-run', model: 'haiku', effort: 'low', schema: RERUN,
  }).then(rerun => ({ id: h.id, trial, rerun })),
)
phase('Verdict')
return agent(args.judgeBrief + '\n\nResults:\n' + JSON.stringify(halves), { label: 'verdict', model: 'opus', effort: 'high', schema: VERDICT })
```

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Build trial | sonnet | medium | 1 | Criteria S-B1 to S-B10 |
| Shell trial | sonnet | medium | 1 | Criteria S-D1 to S-D7 |
| Re-run | haiku | low | 2 | Run each recorded command again and compare |
| Judge | opus | high | 1 | Pass or fail per criterion; a recommendation for OD-2 (shell choice) |

## Brief text

**Both trials.**
- WHY: This is a throwaway. Nothing you write is merged. Its only product is evidence, so record every command and its output.
- RULES: Work on the branch `spike/modernization`. Do not open a pull request. Do not tidy. When a criterion fails, record how it failed and move on.

**Build trial.**
- GOAL: Find out whether the editor works when Vite builds it, first from the nine sections joined by a plugin, then with `legacy/04-render2d.js` as a real ES module.
- WHAT TO DO: Follow criteria S-B1 to S-B10 in the plan, in order. For S-B3, build once on this Windows PC and once in a temporary CI job on Linux, and compare every output file's sha256. For S-B5 and S-B7, write the smallest tool that can pass or fail, then plant the defect the plan names. For S-B9 and S-B10, move the four core files as stage R1.4 describes: imports with no file extension, and a hand-written `src/core/gridwalk-core.js` that re-exports the four modules, beside the unchanged `gridwalk-core.d.ts`. Then rename one core module to `.ts` and run `vite build`, `npm test` and `npm run typecheck`, with `allowJs` off and with it on.
- ALREADY RULED OUT: A framework. A rewrite of any section. Loading the built page from a `file://` address.

**Shell trial.**
- GOAL: Find out whether the built editor works inside a Tauri 2 shell on Windows and on the Mac.
- WHAT TO DO: Follow criteria S-D1 to S-D7. Build the Mac app in a temporary CI job on a macOS runner that runs on a push to the spike branch, and upload it as an artifact. Sign it ad hoc so it opens on Apple Silicon. Write five lines for the owner on how to open it and what to try in Walk.
- RULES: Use a throwaway identifier and a throwaway link scheme, not the names in OD-11 (identifier and scheme). Fetch current Tauri documentation through Context7 before using any plugin. Every dependency you add must be MIT, Apache-2.0, ISC or BSD licensed; record each licence from the project's own licence file.
- ALREADY RULED OUT: Driving the Windows app by starting the Edge browser. Attach to the app's own web view only.

**Judge.**
- GOAL: A verdict for each of the seventeen criteria, and one paragraph each on two questions. Is the conversion design sound? Which shell should OD-2 (shell choice) recommend, and what would change that?
- RULES: A criterion passes only if the re-run agrees with the trial. Mark a criterion "not determined" where the evidence is missing; do not guess.

## Gates

- S-B1, S-B2, S-B5, S-B7, S-B9 and S-B10 pass. If S-B1, S-B2, S-B5 or S-B7 fails, the run stops for a re-plan. If only S-B9 or S-B10 fails, the judge names the import convention and the type route that did work, and the orchestrator corrects the briefs of stages R1.4 and R1.6 before they start.
- If S-D2 fails on the Mac, run the shell trial once more on Electron with the same seven criteria before the judge writes the recommendation.
- The owner's try of the Mac build does not block the run. Its result is recorded when it arrives.

## What merges

One documents-only pull request: `docs/research/<date>-modernization-spike.md`, written by the orchestrator from the verdict. The spike branch is kept, unmerged, until Run 3 starts. The same pull request corrects the lines of `AGENTS.md`, `docs/TESTING.md` and `README.md` that the first slice made untrue, so the documents are right while the run rests.

## The go or no-go stop

The run stops here. The plan's section 4 has the rules, under "The go or no-go stop (after R1.2)". The orchestrator's own steps:

1. Read the spend with the session-report skill. Divide tokens and hours by merged pull requests. Forecast every remaining stage from those figures.
2. Write `_local/runs/<date>-modernization/go-no-go.html` with what the plan's section 7 lists. Put `<meta name="doc-kind" content="decision-walkthrough">` in its head. Write each choice as what the owner gets and what it costs, in plain words.
3. Send the short report with the page's path. Add the ask to "Waiting for the owner" in the state file and on the tracking issue.
4. Stop. Start no stage in any lane.
5. When the owner answers, quote the answer in the state file. At a go, follow "At a go" in the plan. At a no, close the tracking issue with a note.

## Budget

Five agents, or seven with the Electron re-run. Four to six hours, with a hard limit of one working day.
