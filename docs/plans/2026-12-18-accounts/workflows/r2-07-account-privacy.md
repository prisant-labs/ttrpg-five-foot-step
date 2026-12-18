# R2.7 (account and privacy): workflow outline

Plan: [stage R2.7](../../2026-12-18-accounts.md#r27-account-and-privacy), and section 3.7. Shared rules: [README.md](../../2026-12-13-modernization-run/workflows/README.md).

## Shape

Shape A, two pull requests in order. One challenger with a checker on the deletion function, before it merges.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Implementer | sonnet | medium | 2 | The pull requests |
| Verifier | haiku | low | 2 | Proofs |
| Challenger | opus | high | 1 | The deletion function runs with raised rights; attack it |
| Checker | haiku | low | up to 4 | One database test per attack |

## Items

| Id | Branch | Builds |
|---|---|---|
| 2.7a | `feat/export-all-maps` | "Export all my maps": one bundle file holding every map's canonical JSON and the favorites, with a format name and version. A matching import for the web. |
| 2.7b | `feat/delete-account` | "Delete my account": a confirmation that names what will be removed, then the deletion, then sign-out. Local copies stay as device-only maps unless the person removes them. |

## Brief text

- WHY: A person must be able to take their maps out and to remove their account without asking anyone. The export bundle is also how browser maps reach the desktop app in Run 3.
- RULES for 2.7a: The bundle is plain JSON. Each map inside is byte for byte what `canonical()` writes. The export works signed out too, for the device's own maps. Importing a bundle never overwrites an existing map; a map with a known id arrives as a copy.
- RULES for 2.7b: Fetch Supabase's current guidance on deleting a user through Context7 first. Removing a row from `auth.users` needs raised rights. Use the narrowest mechanism the documentation supports. Whatever it is, it deletes only the caller's own user, takes no argument that names a user, and holds no secret in the repository. The cascade from `auth.users` removes the rows in all four tables.
- ALREADY RULED OUT: A service key in the browser. A "soft delete" that keeps the person's rows.
- PROOFS: After deletion, a database test finds no row for the user in `profiles`, `maps`, `share_links`, `favorites` or `auth.users`, and the person's share links stop working. An export followed by an import gives maps whose canonical JSON is identical. P1 to P7 with the switches off.

**Challenger.**
- WHAT TO ATTACK: Deleting another person's account. Calling the function as `anon`. Calling it twice at once. A deletion that fails halfway and leaves rows behind. A share link that still resolves afterwards. A session that still works afterwards.

## The orchestrator's own step

Write the privacy needs list from the plan's section 3.7 as `docs/research/<date>-privacy-needs.md`, updated with what was built. It lists needs. It contains no policy text and no legal advice.

## Gates

- Every confirmed attack has a defence and a test before 2.7b merges.

## Budget

About nine agents. Four to six hours.
