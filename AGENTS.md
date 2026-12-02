# AGENTS.md: materials

Rules from `~/Documents/CLAUDE.md` apply in full. Read `PLAN.md` and
`HANDOFF.md` first.

- No em dash characters anywhere. Check: `node tools/check-no-em-dash.mjs`.
- Nothing fetched from another host. Libraries from npm, bundled by Vite.
- Tuning numbers live in `data/*.json`, not in code.
- `src/sim/` never imports three.js or the DOM. Tests run it headless.
- `src/sim/cpu.ts` and `src/sim/solver.wgsl` are the same step: change both
  together.
- Paul writes all story, names, dialogue and lesson wording: leave `[Paul]`.
- Preflight: `.swarm/preflight.sh` (`npm run check`). Green before every
  commit. Conventional Commits.
