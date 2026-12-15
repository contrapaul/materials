# AGENTS.md: materials

Rules from `~/Documents/CLAUDE.md` apply in full. Read `PLAN.md` and
`HANDOFF.md` first.

- No em dash characters anywhere. Check: `node tools/check-no-em-dash.mjs`.
- Nothing fetched from another host. Libraries from npm, bundled by Vite.
- Tuning numbers live in `data/*.json`, not in code.
- `src/sim/` never imports three.js or the DOM. Tests run it headless.
- `src/sim/cpu.ts` and `src/sim/solver.wgsl` are the same step: change both
  together. After changing either, open the game and run
  `await lab.parity()` in the console: every case must say `ok: true`
  (Vitest has no GPU, so this check is not in preflight).
- Paul writes all story, names, dialogue and lesson wording: leave `[Paul]`.
- Preflight: `.swarm/preflight.sh` (`npm run check`). Green before every
  commit. Conventional Commits.

## Swarm (P1 onward)

Inkling builders work in their own worktrees, one role each. The lead owns
`src/core/types.ts`, `src/game/`, `src/sim/`, `src/spike/`, the HTML pages,
config files and the plan documents. `.swarm/ownership` lists who owns what;
the guard enforces it. A role that needs a change elsewhere writes it in
`docs/requests/<role>.md`. Task cards for P1 are in `docs/plan/P1.md`.
