# R1.11 (documents and release): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

> **Corrected at the go on 2026-12-19.** Rows GO-17 and GO-19 of [the amendments](amendments-2026-12-18.md) changed this file. Where they differ from the text below, they win.

Plan: [stage R1.11](../../2026-12-13-modernization-run.md#r111-documents-and-release), and section 7 for the reports. Shared rules: [README.md](README.md).

## Shape

Two writers in parallel on different files, then two reference checkers, one per writer. One invocation, four agents. Then the orchestrator's own steps.

```js
export const meta = {
  name: 'r1-11-docs',
  description: 'Update the documents, then check every path and command in them',
  phases: [{ title: 'Write' }, { title: 'Check references' }],
}
const out = await pipeline(
  [args.agentDocs, args.userDocs],
  set => agent(set.brief, { label: `write:${set.id}`, phase: 'Write', model: 'sonnet', effort: 'medium', isolation: 'worktree', schema: IMPL_RESULT }),
  (impl, set) => agent(set.checkBrief + '\n\nBranch: ' + impl.branch, {
    label: `refs:${set.id}`, phase: 'Check references', model: 'haiku', effort: 'low', schema: REF_CHECK,
  }).then(check => ({ set: set.id, impl, check })),
)
return out
```

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Writer, agent-facing documents | sonnet | medium | 1 | `AGENTS.md`, `docs/TESTING.md`, `docs/FIRST-PERSON.md`, `docs/SCHEMA.md`, `docs/RELEASING.md`, `docs/ARCHITECTURE.md`, the add-content skill, `.claude/plab-ship.local.md`, the pull request template |
| Writer, owner-facing documents | sonnet | medium | 1 | `README.md`, `CHANGELOG.md`, `docs/ROADMAP.md`, `docs/TRANSITION.md`, `docs/HISTORY.md`, `docs/BACKLOG.md`, `docs/learn/editor-structure/README.md`, `prototypes/README.md` |
| Reference checker | haiku | low | 2 | Every path, command, script name and issue number in the changed documents |

## Brief text

**Both writers.**
- GOAL: The documents describe the repository as it is after Run 1.
- WHAT TO DO: Read the plan's section 1 for what changed. Read the repository for what is true now; where the two disagree, the repository wins and you report the disagreement.
- RULES: Follow the project's writing rules: full sentences under 25 words, a subject and a verb in each, the same word for the same thing, reference ids with a short handle. Use "Five Foot Step" in anything a person reads. Keep the internal names that AGENTS.md says to keep: the `gridwalk.*` keys, the default seed, `window.Gridwalk`. Do not touch `LICENSE`.

**Agent-facing writer.**
- `AGENTS.md`: one app, not two. Remove "Do not add a build step". Replace the rule "New features go into phase 1 first" with one sentence that names the decision of 2026-12-13. Rewrite "Commands" from `package.json` as it now is. Rewrite "Where things live". Keep "Rules that must hold" 1 to 6, with paths corrected.
- `docs/TESTING.md`: every proof in `docs/plans/2026-12-13-modernization-run/proofs.md` with its command, when to run it and what a green run does not prove. Re-count the test files and tests.

**Owner-facing writer.**
- `CHANGELOG.md`: under `## [Unreleased]`, in plain words for the DM: Bird's-eye works offline and was re-tuned; the one-file copy is no longer built. Everything else goes under "For developers".
- `docs/HISTORY.md`: add the reversal of "Phase 1 stays one file", dated, with the reason. Do not rewrite the old reasoning.
- `docs/learn/editor-structure/README.md`: mark Part 3 as done by this run, with a link to the plan.

**Reference checker.**
- GOAL: For every changed document, test every file path, every `npm run` command, every script name and every issue number against the repository and GitHub.
- WHAT TO RETURN: One line per broken reference: document, line, the reference, what is actually there.

## The orchestrator's own steps

1. Run the search from the plan's acceptance criterion 1 and compare the hits with the allowed list. The allowed history records are `docs/FEATURES.md` line 745, `docs/releases/`, `docs/research/` and the released entries of `CHANGELOG.md`. (GO-17)
2. Walk the plan's Run 1 outcome list. Run each line's command. Paste the output into the release document. For frame parity, run `node scripts/fp-ab.cjs --ref <start-sha>` and paste both commit ids it prints. Plain `npm run fp-ab` compares with `main` or the baseline file, and could compare the release with itself (V-8, release evidence).
3. Write `docs/releases/v<next>.md`: what the DM gains; what the codebase gains; which claims a person checked. It ends with the owner's release checklist: the hand checks nothing automated covers, including opening Bird's-eye in a new tab in Safari. Because the one-file copy is gone (OD-12 answered "without"), the release notes say that the editor no longer comes as one file to open from disk, and where the DM opens it instead: the website, or a copy served locally. OD-16 (the editor's address) is asked again before the release.
4. Finish `_local/runs/<date>-modernization/run-report.md`, and run the session-report skill.
5. Follow steps 1 to 3 of `docs/RELEASING.md` to prepare the release pull request.
6. **Stop.** The tag, the GitHub release and the site publish each need the owner's yes. List every merge of the run with its undo tag in the final message.

## Gates

- No broken reference remains.
- Every outcome line has its command output.

## Budget

Four agents. Three to four hours.
