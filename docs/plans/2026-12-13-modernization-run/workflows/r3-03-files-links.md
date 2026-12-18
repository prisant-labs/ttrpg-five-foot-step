# R3.3 (files and links): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Plan: [stage R3.3](../../2026-12-13-modernization-run.md#r33-files-and-links), and section 2.4. Shared rules: [README.md](README.md).

## Shape

Shape A, two pull requests in order.

## Agents

| Role | Model | Effort | Count |
|---|---|---|---|
| Implementer | sonnet | medium | 2 |
| Verifier | haiku | low | 2 |

## Items

| Id | Branch | Builds |
|---|---|---|
| 3.3a | `feat/desktop-open-with` | The file association from OD-10 (map file extension). One running copy: a second start hands its file to the first. A map file dropped on the window opens. |
| 3.3b | `feat/desktop-deep-links` | The link scheme from OD-11. A link that arrives while the app runs, and one that starts the app, both reach the same start-up parser the web uses for the hash. |

## Brief text

- GOAL: A map file opened from the system opens in the app. A link with the app's scheme reaches the app.
- RULES:
  1. Fetch current documentation for file associations, the single-instance plugin and the deep-link plugin through Context7.
  2. With the default answer to OD-10, the app registers for `.json` as an alternative, never as the default handler.
  3. A file that arrives before the page has loaded is held and opened once the editor is ready.
  4. Opening a file while a map has unsaved changes follows the editor's existing "unsaved changes" behaviour. Do not invent a new prompt.
  5. A file that is not a Five Foot Step map shows the editor's existing error. It never crashes the app.
  6. On Windows and Linux a link starts a second copy; the single-instance plugin must pass it to the first.
  7. On the Mac the scheme works only from a bundled build. Say so in the test notes.
- ALREADY RULED OUT: Claiming `.json` as the default handler. A second window per file.
- PROOFS: An automated test on Windows starts the app with a file argument and finds that map open. A second start with another file leaves one app running with the second map. A link with the scheme reaches the running app. The contract tests and the web proofs still pass.

## Gates

- The Mac half of each proof is the owner's hand check, added to "Waiting for the owner". The run does not wait.

## Budget

Four agents. Four to six hours.
