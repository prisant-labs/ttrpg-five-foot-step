# R2.5 (share links): workflow outline

Plan: [stage R2.5](../../2026-12-18-accounts.md#r25-share-links), and section 3.3. Shared rules: [README.md](../../2026-12-13-modernization-run/workflows/README.md).

## Shape

Shape A, three pull requests, one per invocation, in order.

## Agents

| Role | Model | Effort | Count |
|---|---|---|---|
| Implementer | sonnet | medium | 3 |
| Verifier | haiku | low | 3 |

## Items

| Id | Branch | Builds |
|---|---|---|
| 2.5a | `feat/share-boot` | A change to the editor's start-up code, so a `#share=` link survives it. |
| 2.5b | `feat/share-open` | Opening `#share=<token>`: fetch through `get_shared_map`, show the map read-only under a banner, offer "Make a copy". The copy is an ordinary local map with a new record. |
| 2.5c | `feat/share-create` | In the Share window, for a saved map of a signed-in owner: create a link, copy it, list the map's links, revoke one. |

## Brief text

- WHY: This is the owner's decision of 2026-12-13: a read-only link to any saved map, which a viewer can copy. It covers issue #81 (share any map as a link).

**2.5a, the start-up change.**
- WHAT HAPPENS TODAY: the start-up code hands any hash to the generated-map link decoder. For `#share=abc` the decoder rejects it. The start-up code then removes the hash from the address and shows "Could not open that link". The same happens when a link is pasted into an open tab. The cloud code loads later, by dynamic import, and finds no hash.
- GOAL: A hash with a `share=` key is not given to the generated-map decoder. It stays in the address, shows no error, and is handed to the cloud code once that has loaded.
- WHAT TO DO: In the start-up code and in the hash-change handler, look for the `share=` key first, in a few lines that need no cloud code. With the `accounts` switch on, wait for the cloud chunk and pass it the token. With the switch off, show one plain message, "This link needs a newer version of Five Foot Step", and leave the map alone.
- RULES: Generated-map links (`#v=2&s=...`) take exactly the path they take today. A hash with neither key behaves as today.
- PROOFS: A browser test opens `#share=x` with the switch off: one plain message, no error notice. The same test with the switch on: the hash is still in the address when the cloud code reads it. `tests/share-link.test.ts` and `tests/share-link-fuzz.test.ts` pass unchanged. The 16 reference screenshots are unchanged.

**2.5b and 2.5c.**
- RULES:
  1. Generated-map links keep working with no account and no server. Their code path does not change.
  2. The token travels in the hash, never in the query string.
  3. A shared map is read-only: every tool that edits is disabled, and the autosave slot is not overwritten by it.
  4. While `accounts` is off by default, a created link carries the switch override, so it opens for the person who receives it.
  5. A revoked link and an unknown token show the same message: "This link is no longer shared". The reply does not reveal whether a token ever existed.
  6. The link shows the map as last saved. It is live, not a snapshot.
- ALREADY RULED OUT: Packing the whole map into the link. Links for maps that are not saved to an account.
- PROOFS: A browser test, signed out, opens a shared map, sees it read-only and makes a copy. A test that a revoked link shows the message. P1 to P7 with the switches off.

## Gates

- 2.5a merges before any other share code is written.
- Old links open the same maps as before.
- The orchestrator updates issue #81 with what was built.

## Budget

Six agents. Five to seven hours.
