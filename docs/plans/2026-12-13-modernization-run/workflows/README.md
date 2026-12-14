# Workflow outlines: shared shapes and rules

One outline per stage of [the modernization run plan](../../2026-12-13-modernization-run.md) lives in this folder. Each outline names its shape, its agents, the text that goes into each brief, its gates and its budget. This file holds what they share. An outline is a design for a workflow script, not a script to paste: the orchestrator writes the script from it at run time, against the code as it then is.

## Rules for every workflow

1. **Every agent call names its model and its effort.** Nothing inherits the orchestrator's model.
2. **One invocation stays under ten agents.** In practice one invocation handles at most three pull requests.
3. **Items in one invocation run at the same time.** `pipeline()` starts every item at once. Two pull requests share an invocation only when they change no file in common and neither one's proof depends on the other. Where an order matters, each pull request gets its own invocation. The one that merges second is rebased first, and its proofs are run again.
4. **No forks.** Every agent gets a scoped brief and nothing else.
5. **A failed gate stops the stage.** Retry once, one tier up, with the failure quoted in the new brief. A second failure stops the stage and produces a short report. Never re-run the same tier.
6. **Verifiers are cheaper than what they verify.** A Sonnet change is verified by Haiku where the check is a command and a comparison. An Opus conclusion is checked by Sonnet or Haiku against the code.
7. **Agents return summaries.** The orchestrator does not re-read what an agent summarized unless it doubts the summary.
8. **Agents that write code work in a worktree** when another lane is writing at the same time. A second lane sets `FFS_E2E_PORT`, so its browser tests do not collide with the first lane's.
9. **The orchestrator does the outward steps itself**: opening the pull request, waiting for CI, running the merge check, merging and reporting. No subagent merges.
10. **A pull request that waits for the owner's yes is parked, not abandoned.** Every short report names it and what it holds up. It does not hold the `package.json` slot. After the yes it is rebased, its lockfile is regenerated with `npm install`, and its proofs are run again before the merge.
11. **Allow-files are frozen.** The allow-files of proofs M1 and M3 are written in F1. No later agent edits one. A pull request that needs a new entry stops and reports.
12. **The run stops after R1.2 (spike).** No stage past it starts, in any lane, until the owner's go is quoted in the state file. The owner decided this on 2026-12-14.

## Model routing

| Job | Model | Effort |
|---|---|---|
| Re-measure facts, find call sites, re-run a command and compare output | haiku | low |
| Implement from a clear brief; write tests; draft documents; review against a rubric | sonnet | medium |
| Grade types on a large file; turn an attack into a test where judgment is needed | sonnet | high |
| Design an interface, a schema or a state machine; attack a design; write a verdict that drives a decision | opus | high |
| A second attempt after a Sonnet implementer failed a gate | opus | high |

## Shape A: the pull-request pipeline

Used by every stage that produces pull requests from a clear specification.

```js
export const meta = {
  name: 'r1-05-peel',
  description: 'Implement and verify up to three pull requests of one stage',
  phases: [{ title: 'Implement' }, { title: 'Verify' }],
}

// args.items: at most three, and only items that share no file. pipeline() runs them at the same time.
// Each item: { id, branch, brief, verifyBrief, implementModel }
const results = await pipeline(
  args.items,
  item => agent(item.brief, {
    label: `implement:${item.id}`, phase: 'Implement',
    model: item.implementModel || 'sonnet', effort: 'medium',
    isolation: 'worktree', schema: IMPL_RESULT,
  }),
  (impl, item) => {
    if (!impl || impl.status !== 'ready') return { item, impl, verify: null }
    return agent(item.verifyBrief + '\n\nBranch to check: ' + impl.branch, {
      label: `verify:${item.id}`, phase: 'Verify',
      model: 'haiku', effort: 'low', schema: VERIFY_RESULT,
    }).then(verify => ({ item, impl, verify }))
  },
)
return results
```

After the workflow returns, the orchestrator applies the gate to each item:

1. Every proof in `verify.proofs` passed. If not, retry the item once with `implementModel: 'opus'` and the failure quoted.
2. Predict the merge check's answer from the branch: the deleted files (`git diff -M --diff-filter=D --name-only`) and the net line count, both against the merge base. A predicted ask that the plan does not list stops the item.
3. Open the pull request from the template. State the size before and after.
4. Wait for CI. Run the merge check with `--tag`. Merge on `VERDICT: merge` with the printed command. On `VERDICT: ask JP`, park the pull request under rule 10.
5. Update the state file. Send the short report.

## Shape B: design, challenge, check

Used where a wrong design is expensive: the shared types, the platform interface, the database, the sync engine and the redirects.

```js
export const meta = {
  name: 'r1-07-platform-design',
  description: 'Design, attack the design, check each attack against the code',
  phases: [{ title: 'Design' }, { title: 'Challenge' }, { title: 'Check' }],
}

phase('Design')
const design = await agent(args.designBrief, { label: 'design', model: 'opus', effort: 'high', schema: DESIGN })

phase('Challenge')
const attacks = await agent(args.challengeBrief + '\n\nThe design:\n' + JSON.stringify(design), {
  label: 'challenge', model: 'opus', effort: 'high', schema: ATTACKS,
})

phase('Check')
const checked = await parallel(attacks.items.map(a => () =>
  agent(args.checkBrief + '\n\nThe claim to test:\n' + JSON.stringify(a), {
    label: `check:${a.id}`, model: args.checkModel || 'sonnet', effort: 'medium', schema: CHECKED,
  })
))
return { design, attacks, checked: checked.filter(Boolean) }
```

The barrier before `Check` is deliberate: the challenger needs the whole design. The orchestrator then folds every confirmed attack into the design before any implementation starts. If more than eight attacks come back, the orchestrator checks the eight most severe and logs how many it dropped.

## Return shapes

| Name | Fields |
|---|---|
| `IMPL_RESULT` | `status` (`ready`, `blocked`), `branch`, `files_changed`, `proof_output` (one entry per proof: code, command, last lines), `deviations` (anything done differently from the brief, with the reason), `findings` (bugs seen and not fixed) |
| `VERIFY_RESULT` | `proofs` (one entry per proof: code, command, `pass`, the output lines that show it), `criteria` (one entry per acceptance criterion: number, `met`, evidence), `allow_file_changed` (true if the branch changes an allow-file of M1 or M3), `deleted_files`, `concerns` |
| `DESIGN` | `summary`, `artifacts` (file path and content), `open_questions` |
| `ATTACKS` | `items` (each: `id`, `claim`, `scenario` as concrete steps, `severity`) |
| `CHECKED` | `id`, `verdict` (`confirmed`, `refuted`, `unclear`), `evidence` (file and line, or command and output) |

## The brief template

Every brief is written to be read by someone who knows nothing about the run. Fill every heading. Leave none as "see above".

```
You are working on Five Foot Step, a battle map editor for a tabletop game master.
Repository: <path>. Start from branch <branch> at commit <sha>.

GOAL
<one or two sentences: what must be true when you finish>

WHY
<one or two sentences: what this step is for in the larger change>

FILES YOU MAY CHANGE
<exact paths>

FILES YOU MUST NOT CHANGE
<exact paths or folders, and the reason>

WHAT TO DO
<numbered steps>

RULES
- Change no behaviour. If you find a bug, write it under FINDINGS and leave it.
- Do not add a dependency. <or: the only dependency you may add is X, licence Y.>
- Do not start installed Microsoft Edge. Use Playwright's own Chromium.
- Write multi-line scripts to a file and run the file.
- Line endings are LF.
<stage-specific rules>

ALREADY RULED OUT
<approaches that were tried or rejected, so you do not repeat them>

ACCEPTANCE CRITERIA
<numbered, copied from the plan>

PROOFS TO RUN, AND WHAT A PASS LOOKS LIKE
<each command, and the output line that shows a pass>

WHAT TO RETURN
<the return shape, field by field>
```

A verifier's brief has the same headings, with this GOAL: "Decide whether branch `<branch>` meets the acceptance criteria. Run every proof yourself from a clean checkout. Trust no output you did not produce."

## Ids

Run 1 pull requests carry the ids the plan gives them, such as G1, F2, T3 or BE2. Run 2 and Run 3 pull requests carry stage-based ids, such as 2.1a or 3.6b, which each outline defines. P, M or B followed by one digit always names a proof from [proofs.md](../proofs.md).

## What every stage outline contains

| Heading | Content |
|---|---|
| Shape | A or B, and how many invocations |
| Agents | Role, model, effort and count |
| Items | One row per pull request: id, branch name, and what is specific to it |
| Brief text | The stage's GOAL, FILES, RULES, ALREADY RULED OUT and PROOFS, ready to drop into the template |
| Gates | What must hold before the stage moves on |
| Budget | Agents, and rough wall-clock time. All low confidence. |
