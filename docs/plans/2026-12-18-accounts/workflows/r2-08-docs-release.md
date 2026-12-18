# R2.8 (documents and release): workflow outline

Plan: [stage R2.8](../../2026-12-18-accounts.md#r28-documents-and-release). Shared rules: [README.md](../../2026-12-13-modernization-run/workflows/README.md).

## Shape

The same as [stage R1.11](../../2026-12-13-modernization-run/workflows/r1-11-docs-release.md): two writers in parallel, a reference checker for each, then the orchestrator's own steps. One invocation, four agents.

## Agents

| Role | Model | Effort | Count |
|---|---|---|---|
| Writer | sonnet | medium | 2 |
| Reference checker | haiku | low | 2 |

## Brief text

**Agent-facing writer.** `AGENTS.md`, `docs/TESTING.md`, `docs/SCHEMA.md`, `docs/RELEASING.md`.
- Add: `src/cloud/` and `supabase/` under "Where things live"; `npm run test:db`; the two switches and how to turn them on for a test; the three environments; the rule that migrations reach a hosted project only through `supabase-deploy.yml`, started by hand with the owner's yes; the rule that a release which raises `SCHEMA_VERSION` ships the web and the desktop app together.
- In `docs/SCHEMA.md`: the server stores the canonical text and the schema version; a newer document opens read-only.

**Owner-facing writer.** `README.md`, `CHANGELOG.md`, `docs/ROADMAP.md`, `docs/BACKLOG.md`.
- `CHANGELOG.md`: the DM sees nothing new in this release, because both switches are off. Say so in one plain sentence. Everything else goes under "For developers".
- Write a short page for the owner: how to turn each switch on for yourself on the live site, and what to try.

**Rules for both.** The project's writing rules. No secret, key or project reference in any document.

## The orchestrator's own steps

1. Build the release build. Run the browser test that proves no request leaves the origin with the switches at their defaults.
2. Walk the plan's Run 2 outcome list. Mark each line "proven", or "built, not proven" with the missing setup step.
3. Write `docs/releases/v<next>.md` and finish the run report. Run the session-report skill.
4. Prepare the release pull request by `docs/RELEASING.md`.
5. **Stop.** The tag, the release and the site publish each need the owner's yes. So does the first run of `supabase-deploy.yml` against staging, and every run after it.

## Gates

- Both switches are off in the release build.
- No broken reference remains in the changed documents.

## Budget

Four agents. Three to four hours.
