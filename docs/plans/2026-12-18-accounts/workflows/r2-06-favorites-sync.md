# R2.6 (favorites sync): workflow outline

Plan: [stage R2.6](../../2026-12-18-accounts.md#r26-favorites-sync), and section 3.4. Shared rules: [README.md](../../2026-12-13-modernization-run/workflows/README.md).

## Shape

Shape A, one pull request, one invocation.

## Agents

| Role | Model | Effort | Count |
|---|---|---|---|
| Implementer | sonnet | medium | 1 |
| Verifier | haiku | low | 1 |

## Brief text

- GOAL: Favorites made on a device before sign-in reach the account after sign-in, and favorites on the account reach the device.
- WHY: Stage R2.1 keeps favorites on the device with a queue of pending changes. This stage sends that queue to the `favorites` table and reads the table back.
- WHAT TO DO: On sign-in, replay the pending changes that were made signed out or under this account, in the order they were made. A pending change that carries another account stays where it is, unsent. Then fetch the account's favorites and replace the device's list with the result. After that, send each change as it happens, and queue it while offline. A starred map uses the kind `map` with the map's id.
- RULES: For each favorite, the latest change the server receives wins. The device's clock decides nothing. A favorite whose id this version does not know is kept in storage and on the server, and is not shown. Favorites of a signed-out device stay on the device.
- ALREADY RULED OUT: Merging by device timestamps. A separate "starred" column on `maps`.
- PROOFS: A two-device test: A adds a favorite while signed out and signs in; B, signed in, sees it. B removes it; A no longer shows it. A favorite with an unknown id survives a round trip through both devices. A second account on the same browser sends none of the first account's pending changes. P1 to P7 with the switches off.

## Gates

- The two-device test passes.

## Budget

Two agents. Two to three hours.
