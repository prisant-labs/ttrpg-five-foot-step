# R2.1 (local library): workflow outline

Plan: [stage R2.1](../../2026-12-18-accounts.md#r21-local-library), and section 2.3 for the library's fields. Shared rules: [README.md](../../2026-12-13-modernization-run/workflows/README.md).

## Shape

Shape A, one pull request per invocation, four invocations in order.

## Agents

| Role | Model | Effort | Count |
|---|---|---|---|
| Implementer | sonnet | medium | 4 |
| Verifier | haiku | low | 4 |

## Items

| Id | Branch | Builds |
|---|---|---|
| 2.1a | `feat/switches` | `src/cloud/flags.ts`: the `library` and `accounts` switches, each with a build-time default and a `localStorage` override. `src/cloud/index.ts` as a chunk the editor loads by dynamic import only when a switch is on. |
| 2.1b | `feat/library-store` | The library store behind the platform interface: IndexedDB on the web. Records as the plan's section 2.3 lists them. The save rule: a save names the `localRev` it started from, inside one transaction; a stale save becomes a copy. The identity rule of section 2.3: a map is tied to a record only when this tab opened it from that record or first saved it there; any other map becomes a new record at its first edit. |
| 2.1c | `feat/my-maps` | The "My maps" list: open, rename, duplicate, delete with a 30-day "Recently deleted", star. On first use, copy the map in the autosave slot into the library and leave the slot alone. Write the companion key beside the autosave slot (record id, `localRev`, sha256) only while `library` is on. "Continue" ties the map to its record only when all three match. |
| 2.1d | `feat/favorites-local` | Favorite objects, prebuilts and settings, kept on the device, sorting first in their lists. A short queue of pending changes for later sync. |

## Brief text

- WHY: This is the half of accounts that needs no account. It gives the DM more than one saved map on a device, and it is the local side that sync will later mirror.
- RULES:
  1. With both switches off, nothing changes: no new storage key is written, no chunk is fetched, and the 16 reference screenshots match.
  2. The editor keeps writing `gridwalk.autosave.v1` exactly as today, whatever the switches say.
  3. Every edit still goes through the op history. The library stores documents; it never edits a map.
  4. Store the document as the text `canonical()` produces.
  5. A favorite whose id this version does not know is kept and not shown.
  6. The screens follow the owner's answers to the R2.0 prototype round.
- ALREADY RULED OUT: A new framework for the list. Renaming any `gridwalk.*` key. Removing or repurposing the autosave slot.
- PROOFS: P1 to P7 with the switches off. New unit tests for the store, including the two-tab rule with two connections to one database. A browser test with `library` on: the autosave map appears in the list; a favorite object sorts first. A browser test that no request leaves the origin with only `library` on. Tests for the identity rule: a file opened and edited becomes a new record; a file opened and not edited leaves no record; "Continue" with a stale companion key continues as a new record.

## Gates

- A visible change with the switches off stops the stage.
- The new screenshots taken with the switch on are reviewed by the orchestrator against the owner's answers.

## Budget

Eight agents. Six to ten hours.
