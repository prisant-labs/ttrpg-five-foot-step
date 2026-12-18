# R2.4 (sync): workflow outline

Plan: [stage R2.4](../../2026-12-18-accounts.md#r24-sync), and section 2.3 for the policy. Shared rules: [README.md](../../2026-12-13-modernization-run/workflows/README.md).

This stage carries the most risk in Run 2. A sync bug can lose a DM's map.

## Shape

- First: Shape B (design, challenge, check), one invocation.
- Then: Shape A, three pull requests in order.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Designer | opus | high | 1 | The engine's states and transitions |
| Challenger | opus | high | 1 | Stories in which a map is lost, duplicated without need, or replaced under the DM |
| Checker | sonnet | medium | up to 6 | One two-device test per story |
| Implementer | sonnet | medium | 3 | The pull requests |
| Verifier | haiku | low | 3 | Proofs |

## Brief text

**Designer.**
- GOAL: A small state machine for one map's sync: clean, dirty, saving, conflict, read-only because the document is newer, and deleted. Every event and what it does in each state.
- THE POLICY, which is fixed: a save names the revision it started from; a save whose revision is gone becomes a copy. No merge. No silent overwrite. Device clocks decide nothing. The map open in the editor is never replaced under the DM. `delete_map` raises `rev`, and a deleted row never accepts a different document. A device resends a save whose reply was lost before it sends anything newer. A map from a file, the autosave slot or a share copy is a new record unless this tab opened it from its record.
- RULES: The engine talks to the server only through `save_map`, `delete_map` and `list_maps`. It talks to the device only through the library store. It has no access to the editor except a small port: "which map is open", "the open map has a new id", "show this notice". It must be testable with two instances in one test process.

**Challenger.**
- WHAT TO ATTACK: The plan's case table, row by row. Then: a conflict on the open map in the middle of a drag. A conflict copy that itself conflicts. A reply lost twice. A device that goes offline between the fetch and the local write. A delete and a rename at once. A sign-out with unsynced maps. A sign-in as a different person on the same browser. A map at the account limit. A document one byte over the size limit. An older client and a newer client alternating. Two tabs and one server. An older file of a saved map, opened and edited. "Continue" after another tab saved. More edits after a lost reply.
- WHAT TO RETURN: Each story as numbered steps on device A, device B and the server, with the state that must hold at the end.

**Implementers.**

| Id | Branch | Builds |
|---|---|---|
| 2.4a | `feat/sync-engine` | The engine from the design, with the two-device test harness against local Supabase |
| 2.4b | `feat/sync-conflict` | The conflict path: fetch, compare, make the copy, give the open map its new id, show the notice |
| 2.4c | `feat/sync-offline` | The queue: dirty maps wait, retry with backoff, and survive a reload |

- RULES: The schema rules of section 2.3 hold. A newer document opens read-only and is never written. An older document is migrated in memory and pushed only after an edit. Unknown ids are kept.
- PROOFS: The two-device test for every row of the case table and every confirmed story. The randomized test: many interleavings on two devices, with a fixed seed printed on failure. Its operations are save, delete, go offline, come back, lose a reply, retry, open an older file of the same map, and "Continue" from the autosave slot. It holds three invariants. Every document that was ever saved still exists, on the server or as a local copy. A conflict copy appears only when another writer wrote in between. The number of records grows only when a map is created, copied or in conflict. P1 to P7 with the switches off.

## Gates

- The three invariants hold for the agreed number of runs with distinct seeds. One failure stops the merge.
- A failure whose cause is the policy, not the code, stops the stage for the owner.

## Budget

About fourteen agents. Ten to sixteen hours.
