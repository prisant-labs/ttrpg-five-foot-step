# R3.7 (documents and release): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Plan: [stage R3.7](../../2026-12-13-modernization-run.md#r37-documents-and-release). Shared rules: [README.md](README.md).

## Shape

The same as [stage R1.11](r1-11-docs-release.md): two writers in parallel, a reference checker for each, then the orchestrator's own steps. One invocation, four agents.

## Agents

| Role | Model | Effort | Count |
|---|---|---|---|
| Writer | sonnet | medium | 2 |
| Reference checker | haiku | low | 2 |

## Brief text

**Agent-facing writer.** `AGENTS.md`, `docs/TESTING.md`, `docs/RELEASING.md`.
- Add: `src-tauri/` under "Where things live"; `npm run desktop:dev` and `npm run desktop:build`; the rule that the editor asks the platform layer and never asks "am I on the desktop"; the rule that no script starts installed Microsoft Edge, including desktop tests; how a desktop release is cut, and which steps need the owner's yes; the names of the signing secrets and where each comes from, with no value.

**Owner-facing writer.** `README.md`, `CHANGELOG.md`, `docs/ROADMAP.md`, and a new install page.
- The install page, in plain words for a DM: where to download; what the "unknown developer" warning looks like on Windows and how to continue; how to allow the app on a Mac in System Settings; that the app works with no internet and no account; how to bring maps over from the browser; what does not work yet, such as Walk on the Mac if the fallback is in use.
- Say that the builds are previews and unsigned, if they are.

**Rules for both.** The project's writing rules. Claim nothing a person has not tried. The Mac checks are the owner's; mark each as "checked by the owner on <date>" or "not yet checked by a person".

## The orchestrator's own steps

1. Walk the plan's Run 3 outcome list. Run each line's check. Mark each line "proven on Windows", "proven on the Mac by the owner" or "not yet checked".
2. Write `docs/releases/v<next>.md` and finish the run report. Run the session-report skill.
3. Prepare the release pull request by `docs/RELEASING.md`.
4. **Stop.** The tag, the release, the site publish and any run of `release-desktop.yml` each need the owner's yes.

## Gates

- No broken reference remains.
- The install page's steps were followed once on this PC, on the real unsigned installer.

## Budget

Four agents. Three to four hours.
