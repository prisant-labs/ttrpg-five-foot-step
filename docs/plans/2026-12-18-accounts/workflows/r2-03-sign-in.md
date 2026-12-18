# R2.3 (sign-in): workflow outline

Plan: [stage R2.3](../../2026-12-18-accounts.md#r23-sign-in), and section 3.5 for the flows and addresses. Shared rules: [README.md](../../2026-12-13-modernization-run/workflows/README.md).

## Shape

Shape A, three pull requests in order. Then one challenger with a checker on the return handling.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Implementer | sonnet | medium | 3 | The pull requests |
| Verifier | haiku | low | 3 | Proofs |
| Challenger | opus | high | 1 | Failure stories for the redirect and the return |
| Checker | sonnet | medium | up to 5 | One browser test per story |

## Items

| Id | Branch | Builds |
|---|---|---|
| 2.3a | `feat/sign-in-client` | `@supabase/supabase-js` (MIT; confirm from the package) inside the cloud chunk only. A client created with `flowType: 'pkce'`. The sign-in window: the email field and the six-digit code field first, then Google and Discord. |
| 2.3b | `feat/sign-in-return` | The return: exchange `?code=`, then remove it from the address with `history.replaceState`, leaving any hash alone. A plain message when a code cannot be exchanged. |
| 2.3c | `feat/account-menu` | The signed-in state in the editor: display name, sign out, and the entry points that later stages fill. |

## Brief text

- WHY: Sign-in is optional and dark. A DM who never turns it on must notice nothing, and a DM who does must never lose the map they had open.
- RULES:
  1. Fetch current `supabase-js` documentation through Context7 before writing any call.
  2. The cloud chunk loads only when `accounts` is on. With it off, no request leaves the origin.
  3. The start-up order is fixed. A few lines in the editor's start-up code, which need no cloud chunk, look for `?code=` in the query and `share=` in the hash. If either is present and the switch is on, the cloud chunk is loaded and awaited before the address is changed. Then today's hash handling runs, unchanged, for any other hash.
  4. Email sign-in uses `signInWithOtp` and `verifyOtp` with the typed code. Under the recommended answer to OD-17 (email code or link), the email template shows the code and no sign-in link, because mail scanners use links up. A code that no longer works gets a message that blames nobody and offers a new code.
  5. Google and Discord use `signInWithOAuth` with `redirectTo` set to the site address from the platform layer. The button calls `IO.flushAutosave(true)` before the page leaves, and the app reopens that map after the return.
  6. The publishable key and the project address come from build-time variables. Nothing secret is in the repository.
  7. No password field exists anywhere.
  8. Sign-out clears the `gridwalk.handoff3d` key. Pending favorites carry the account they were made under, so the next person on this browser does not inherit them.
- ALREADY RULED OUT: The implicit flow; it would put tokens in the hash, where share links live. A popup for sign-in. Anonymous sign-ins.
- PROOFS: P1 to P7 with the switches off. A browser test against local Supabase signs in by email code, reading the code from the local mail catcher on port 54324. Browser tests start a sign-in and return to the same map in three cases: unsaved edits, a file opened a moment ago with no edit, and an edit made 100 ms before the click. A test signs two accounts in and out of one browser; the second sees none of the first's pending favorites and no Bird's-eye handoff. A test that the address has no `?code=` afterwards and that a `#v=2&...` hash survives.

**Challenger.**
- WHAT TO ATTACK: A code that arrives in a browser that did not ask for it. A code used twice. A code older than five minutes. A return while the switch override is missing. A return that lands with both `?code=` and a share hash. Two sign-ins started in two tabs. A sign-out in one tab while the other saves. The site address without its final slash. A sign-in begun on `http://` that returns to `https://`. A second person who signs in on the same browser. An email link opened by a mail scanner before the person sees the email.
- WHAT TO RETURN: Each story as steps, with what the DM should see.

## The owner's hand checks

After 2.3b merges and the setup checklist is done, the orchestrator sends the six checks from `owner-setup-checklist.md`, section 7, and adds them to "Waiting for the owner". Each unanswered check is recorded as "built, not proven". The run does not wait.

## Gates

- Every confirmed story has a test.
- A flow that would need a secret in the repository stops the stage.

## Budget

About twelve agents. Six to ten hours.
