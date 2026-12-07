# Requests: projectile (P11)

## tests/bench/ ownership clash

`.swarm/ownership` lists `tests/bench/` under both the `bench` role (P5 line)
and the `projectile` role (P11 line). The swarm guard resolves the tie in
favour of `bench`, so this role cannot create its test files under
`tests/bench/` (the card tells it to). My edits to `src/bench/panel.ts`,
`src/bench/options.ts` and `src/bench/readouts.ts` (explicit per-file
entries) are accepted; only the shared `tests/bench/` directory is shadowed.

Asked: give the `projectile` role its own test directory, or grant it
`tests/bench/projectile*.test.ts`. Until then this role writes its new tests
under `tests/projectile/` (a path no other role claims) as a workaround.
