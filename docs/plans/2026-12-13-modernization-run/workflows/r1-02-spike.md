# R1.2 (spike): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win. The start-line reference check of 2026-12-18 corrected this outline further. Each line it changed carries the mark "(start line, 2026-12-18)", once per item.

Plan: [stage R1.2](../../2026-12-13-modernization-run.md#r12-spike-a-throwaway-trial-of-the-vite-build-and-a-desktop-shell). Shared rules: [README.md](README.md).

## Shape

Three implementers in parallel, a verifier on each, then one judge. One invocation, seven agents. The barrier before the judge is deliberate: the verdict needs every part. The build criteria are split in two trials, so that no agent carries more than about 200 turns (rule 9 of the model-routing rules). (start line, 2026-12-18)

```js
export const meta = {
  name: 'r1-02-spike',
  description: 'Throwaway trial of the Vite build and a desktop shell, judged against fixed criteria',
  phases: [{ title: 'Trial' }, { title: 'Re-run' }, { title: 'Verdict' }],
}
// args.trials: build trial A (S-B1 to S-B10), build trial B (S-B11 and S-B12), shell trial (S-D1 to S-D7)
const trials = await pipeline(
  args.trials,
  t => agent(t.brief, { label: `trial:${t.id}`, phase: 'Trial', model: 'sonnet', effort: 'medium', isolation: 'worktree', schema: TRIAL }),
  (trial, t) => agent(t.rerunBrief + '\n\nCommands and claimed results:\n' + JSON.stringify(trial.criteria), {
    label: `rerun:${t.id}`, phase: 'Re-run', model: 'haiku', effort: 'low', schema: RERUN,
  }).then(rerun => ({ id: t.id, trial, rerun })),
)
phase('Verdict')
return agent(args.judgeBrief + '\n\nResults:\n' + JSON.stringify(trials), { label: 'verdict', model: 'opus', effort: 'high', schema: VERDICT })
```

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Build trial A | sonnet | medium | 1 | Criteria S-B1 to S-B10 |
| Build trial B | sonnet | medium | 1 | Criteria S-B11 and S-B12, the two tool bake-offs |
| Shell trial | sonnet | medium | 1 | Criteria S-D1 to S-D7 |
| Re-run | haiku | low | 3 | One per trial: run each recorded command again and compare |
| Judge | opus | high | 1 | Pass or fail per criterion for all nineteen; a recommendation for OD-2 (shell choice); the chosen-tool record for S-B11 and S-B12 |

If S-D2 fails on the Mac, the shell trial runs once more on Electron, with its own re-run. That makes nine agents.

## Brief text

**All trials.**
- WHY: This is a throwaway. Nothing you write is merged. Its only product is evidence, so record every command and its output.
- RULES: Work on your own trial's branch: `spike/modernization-build-a`, `spike/modernization-build-b` or `spike/modernization-shell` (row SL-11 of the amendments). You may push to that branch and to no other, never to `main`. Do not open a pull request. Do not tidy. When a criterion fails, record how it failed and move on.
- CI for the spike: add a temporary workflow file on the spike branch. It runs on a push to a branch under `spike/` only, on standard runners: `ubuntu-latest`, and `macos-latest` for the Mac build. Both are free for this public repository. Use no larger runner without the owner's yes. (start line, 2026-12-18)

**Build trial A.** (start line, 2026-12-18)
- GOAL: Find out whether the editor works when Vite builds it, first from the nine sections joined by a plugin, then with `legacy/04-render2d.js` as a real ES module.
- WHAT TO DO: Follow criteria S-B1 to S-B10 in the plan, in order. For S-B3, build once on this Windows PC and once in the temporary CI job on Linux, and compare every output file's sha256. For S-B5 and S-B7, write the smallest tool that can pass or fail, then plant the defect the plan names. For S-B9 and S-B10, move the four core files as stage R1.4 describes: imports with no file extension, and a hand-written `src/core/gridwalk-core.js` that re-exports the four modules, beside the unchanged `gridwalk-core.d.ts`. Then rename one core module to `.ts` and run `vite build`, `npm test` and `npm run typecheck`, with `allowJs` off and with it on.
- S-B1 and S-B4 compare 18 reference screenshots, not 16. They match only on Linux CI: run the comparison in the temporary workflow on your branch, because `e2e.yml` starts only on a pull request or by hand, and the spike opens no pull request. On Windows the only valid comparison is build against build, started with the software-drawing option, because GPU drawing gives different pixels from run to run.
- ALREADY RULED OUT: A framework. A rewrite of any section. Loading the built page from a `file://` address.

**Build trial B.** (start line, 2026-12-18)
- GOAL: Find out which check-only tools can replace two hand-written proofs later: Biome or oxlint for the import check M2 (S-B11), and dependency-cruiser for the dependency check P7 (S-B12).
- WHAT TO DO: Do not wait for trial A. Build your own small copy of the module layout in a scratch folder of the spike branch, from the real section files, and plant the cases there. For S-B11, run Biome, oxlint and the type checker with `checkJs`, each as the M2 check, with an explicit list of globals and no browser environment. Run each on three kinds of case: a clean control that must pass, the missing import of `History`, and one use of each browser global that platform rule 11 forbids. Record which tool catches every case. For S-B12, run dependency-cruiser on four cases: a clean control, a planted forbidden import, a planted new cycle, and a `.js` file that imports a `.ts` file without the extension. Record each result.
- RULES: Run every tool check-only, with no fix or write flag. Each tool must be MIT, Apache-2.0, ISC or BSD licensed; record each licence from the project's own licence file. Fetch current tool documentation through Context7 before you configure a tool.
- WHAT TO RETURN: One entry per case and per tool, with the command and the output. Then one line per criterion naming the tool to use, or "hand-written fallback" for each case no tool catches.
- ALREADY RULED OUT: Letting a tool rewrite source. Putting a browser environment on the globals list, which would hide the `History` trap.

**Shell trial.**
- GOAL: Find out whether the built editor works inside a Tauri 2 shell on Windows and on the Mac.
- WHAT TO DO: Follow criteria S-D1 to S-D7. Build the Mac app in the temporary CI job on a `macos-latest` runner that runs on a push to the spike branch, and upload it as an artifact. Sign it ad hoc so it opens on Apple Silicon. Write five lines for the owner on how to open it and what to try in Walk.
- RULES: Use a throwaway identifier and a throwaway link scheme, not the names in OD-11 (identifier and scheme). Fetch current Tauri documentation through Context7 before using any plugin. Every dependency you add must be MIT, Apache-2.0, ISC or BSD licensed; record each licence from the project's own licence file.
- ALREADY RULED OUT: Driving the Windows app by starting the Edge browser. Attach to the app's own web view only.

**Judge.** (start line, 2026-12-18)
- GOAL: A verdict for each of the nineteen criteria: twelve for the build (S-B1 to S-B12) and seven for the shell (S-D1 to S-D7). Then one paragraph each on two questions. Is the conversion design sound? Which shell should OD-2 (shell choice) recommend, and what would change that? For each of S-B11 and S-B12, record the chosen tool, or the hand-written fallback. F1 reads that record.
- RULES: A criterion passes only if the re-run agrees with the trial. Mark a criterion "not determined" where the evidence is missing; do not guess.

## Gates

- S-B1, S-B2, S-B5, S-B7, S-B9 and S-B10 pass. If S-B1, S-B2, S-B5 or S-B7 fails, the run stops for a re-plan. If only S-B9 or S-B10 fails, the judge names the import convention and the type route that did work, and the orchestrator corrects the briefs of stages R1.4 and R1.6 before they start.
- S-B11 and S-B12 never stop the run. Each has a hand-written fallback, which F1 writes for any case no tool catches. A missing record of the choice does stop it: F1 may not start without the judge's record for both. (start line, 2026-12-18)
- If S-D2 fails on the Mac, run the shell trial once more on Electron with the same seven criteria before the judge writes the recommendation.
- The owner's try of the Mac build does not block the run. Its result is recorded when it arrives.
- At the end of the stage, run `gh workflow run e2e.yml --ref main` and record the run id, the commit and the result in the state file, as rule 8 of the [README](README.md) says.

## What merges

One documents-only pull request. A documents writer (sonnet, medium) drafts `docs/research/<date>-modernization-spike.md` from the verdict. The same writer corrects the lines that the first slice made untrue. (start line, 2026-12-18)

- `AGENTS.md`: the Commands block lists `e2e:app`, and "Where things live" lacks `legacy/foot.html` and `e2e/serve.cjs`.
- `docs/TESTING.md`: the lines that name `e2e:app` and the old browser job names, including lines 31, 206, 218, 268, 285 and 573 today. G0 and G6 each list in their descriptions the lines they make untrue.
- `README.md`.

A reference checker (haiku, low) then tests every changed line against the repository: each path against the file system, each `npm run` name against `package.json`, each quoted line against its file. The three spike branches are kept, unmerged, until Run 3 starts. The documents are right while the run rests.

## The go or no-go stop

The run stops here. The plan's section 4 has the rules, under "The go or no-go stop (after R1.2)". The orchestrator's own steps:

1. Read the spend with the session-report skill. Divide tokens and hours by merged pull requests. Forecast every remaining stage from those figures.
2. Write `_local/runs/<date>-modernization/go-no-go.html` with what the plan's section 7 lists. Put `<meta name="doc-kind" content="decision-walkthrough">` in its head. Write each choice as what the owner gets and what it costs, in plain words.
3. Send the short report with the page's path. Add the ask to "Waiting for the owner" in the state file and on the tracking issue.
4. Stop. Start no stage in any lane.
5. When the owner answers, quote the answer in the state file. At a go, follow "At a go" in the plan. At a no, close the tracking issue with a note. At a no, one pull request also removes the Dependabot limit line that G0 added.

## Budget

Seven agents, or nine with the Electron re-run, and two more for the documents pull request: the writer and the reference checker. Four to six hours, with a hard limit of one working day. (start line, 2026-12-18)
