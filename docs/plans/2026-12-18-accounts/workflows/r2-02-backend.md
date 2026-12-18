# R2.2 (backend): workflow outline

Plan: [stage R2.2](../../2026-12-18-accounts.md#r22-backend), and sections 2.3 and 3.1 to 3.3 for the design. Shared rules: [README.md](../../2026-12-13-modernization-run/workflows/README.md).

Lane D. Nothing in this stage reaches a real Supabase project.

## Shape

- First: Shape B (design, challenge, check), one invocation.
- Then: Shape A, three pull requests, one per invocation.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Designer | opus | high | 1 | Exact SQL for the tables, policies and functions |
| Challenger | opus | high | 1 | Attack it |
| Checker | haiku | low | up to 6 | Turn each attack into a database test and run it |
| Implementer | sonnet | medium | 3 | The pull requests |
| Verifier | haiku | low | 3 | Proofs |

## Brief text

**Designer.**
- GOAL: Migrations for `profiles`, `maps`, `share_links` and `favorites`, their row-level security, and the functions `save_map`, `delete_map`, `list_maps`, `create_share_link`, `revoke_share_link` and `get_shared_map`, exactly as the plan's sections 2.3 and 3.1 to 3.3 describe.
- RULES: Fetch current Supabase documentation through Context7 for every feature you use. Policies are written `(select auth.uid()) = owner_id` and granted `to authenticated`. `anon` gets no policy on any table. Every function sets `search_path = ''` and names every object with its schema. Only `get_shared_map` is security definer, and it takes only the token. `maps.doc` is `text` with a size check. `rev` is raised only by `save_map` and `delete_map`. `delete_map(id, base_rev)` sets `deleted_at` and raises `rev`, and only when `base_rev` matches; a stale delete answers "conflict" and deletes nothing. A deleted row answers "conflict" to every different document. A save that repeats the stored `doc_sha256` answers "saved". Every table cascades from `auth.users`.
- WHAT TO RETURN: The SQL, and a table of every function with its caller, its rights and each refusal.

**Challenger.**
- GOAL: Ways to read or change data that is not yours, or to break the save rule.
- WHAT TO ATTACK: Reading another user's map by id. Writing to a table directly, around `save_map`. Calling a function with another user's id. Reading as `anon` anything but a shared map. Reading a revoked link, or a link to a deleted map. Learning from `get_shared_map` whether a token exists. Raising or lowering `rev` by hand. Saving an older schema over a newer one. Two saves with the same `base_rev` at the same instant. A save onto a deleted row. A delete with a stale `base_rev`. A repeated save after the row has moved on. A document over the size limit. More maps than the account limit. A function tricked through its search path. A share link that outlives its owner's account.
- WHAT TO RETURN: Each attack as SQL steps under a named role, with what should happen.

**Checker.**
- GOAL: One pgTAP test for the attack you were given. Run it against the design on local Supabase.
- WHAT TO RETURN: `confirmed` if the attack works, `refuted` if the design stops it, with the test file.

**Implementers.**

| Id | Branch | Builds |
|---|---|---|
| 2.2a | `feat/supabase-scaffold` | `supabase/config.toml`, the pinned CLI version, `npm run test:db`, `.github/workflows/backend.yml` |
| 2.2b | `feat/supabase-schema` | The migrations for the four tables and their policies; a pgTAP test per table as the owner, as another user and as `anon` |
| 2.2c | `feat/supabase-functions` | The functions; a test for every refusal; every checker test kept as a regression test |

- RULES: `backend.yml` runs on pull requests that touch `supabase/**` or `src/cloud/**`, and by hand. It uses the local stack's public test keys and needs no secret. Keep `.env.local` out of git.
- PROOFS: `supabase db reset` applies every migration to an empty database. `npm run test:db` passes. `supabase db lint` reports nothing.

## Gates

- Every confirmed attack has a defence and a test that fails without it, before 2.2b starts.
- An attack that needs a different table design stops the stage.
- No command in this stage talks to a hosted project. `supabase link`, `supabase db push` and `supabase login` are not run.

## Budget

Up to 14 agents. Eight to twelve hours.
