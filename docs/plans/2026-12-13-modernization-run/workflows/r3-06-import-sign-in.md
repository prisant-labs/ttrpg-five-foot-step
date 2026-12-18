# R3.6 (library import and desktop sign-in): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Plan: [stage R3.6](../../2026-12-13-modernization-run.md#r36-library-import-and-desktop-sign-in), and sections 2.3 and 3.5. Shared rules: [README.md](README.md).

The second half of this stage runs only if Run 2 has shipped. Stage R3.0 records which.

## Shape

- 3.6a: Shape A, one pull request.
- 3.6b, only if Run 2 shipped: one challenger with checkers first, then Shape A, one pull request.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Implementer | sonnet | medium | 1 or 2 | The pull requests |
| Verifier | haiku | low | 1 or 2 | Proofs |
| Challenger | opus | high | 0 or 1 | Failure stories for the desktop redirect |
| Checker | sonnet | medium | up to 5 | A test or a written hand check per story |

## Items

| Id | Branch | Builds |
|---|---|---|
| 3.6a | `feat/desktop-import` | "Import maps" in the app: read the bundle file that "Export all my maps" writes on the web. If Run 2 has not shipped, also build the export on the web here, from the outline of stage R2.7. |
| 3.6b | `feat/desktop-sign-in` | Sign-in inside the app: email code first; Google and Discord through the system browser, returning by deep link. |

## Brief text

**3.6a.**
- RULES: An imported map never overwrites one that exists; a map with a known id arrives as a copy. Each imported map's canonical JSON equals the exported one, byte for byte.
- PROOFS: Export on the web build, import in the app, compare every map.

**3.6b.**
- GOAL: A person signs in inside the app without the app ever showing a provider's sign-in page in its own web view.
- RULES:
  1. Fetch current `supabase-js` and deep-link documentation through Context7.
  2. Email code needs no redirect and comes first in the window. It must work in a development build.
  3. For Google and Discord: call `signInWithOAuth` with `skipBrowserRedirect: true` and `redirectTo` set to the app's link; open the returned address in the system browser through the platform layer; on the deep link, call `exchangeCodeForSession`.
  4. The exchange happens in the same storage that started the flow.
  5. On the website, a `?code=` that cannot be exchanged shows "Finish signing in inside the desktop app" and no error. This covers a missing entry in Supabase's redirect list.
  6. The desktop window never asks the person to click the email link. It asks for the code.
- ALREADY RULED OUT: A provider page inside the app's web view; Google refuses it. A local web server as the main return path; it stays a fallback for development builds only.

**Challenger.**
- WHAT TO ATTACK: The deep link arrives when the app is closed. It arrives twice. It arrives in a second copy on Windows. Another program has registered the same scheme. The code is older than five minutes. Two sign-ins were started. The redirect list lacks the app's link. The person finishes in the browser and never returns. The app is offline when the link arrives. The session expires while the app is offline for a week.
- WHAT TO RETURN: Each story as steps, with what the person should see.

## Gates

- Every confirmed story has an automated test on Windows, or a written hand check for the Mac.
- The owner's hand check of Google and Discord sign-in in the app is added to "Waiting for the owner".

## Budget

Four to ten agents. Four to eight hours.
