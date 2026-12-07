# Requests from turn (P11)

## Ownership conflict: tests/specimen/ is claimed by both specimen and turn

`.swarm/ownership` gives `tests/specimen/` to the P5 `specimen` role and also to
`turn` (P11). The guard attributes `tests/specimen/**` to `specimen`, so turn
cannot create or edit any file there (both `tests/specimen/turn.test.ts` and an
append to `tests/specimen/maths.test.ts` were denied).

The task card says turn owns `tests/specimen/`. Requested fix (lead): either
remove `tests/specimen/` from the P5 `specimen` line for P11, or add
`tests/turn/` to the `turn` line.

Workaround for now: turn's new tests live in `tests/turn/turn.test.ts` (an
unclaimed path the guard allows). It imports and tests
`src/specimen/maths.ts`'s `fitTurn` directly, so coverage is unchanged.
