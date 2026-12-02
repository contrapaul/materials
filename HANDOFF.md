# HANDOFF

Newest entry first.

## 2026-12-02: P1 started with an Inkling swarm

**Asked:** start P1 and put the Inkling swarm to work.

**Built by the lead (commit 5727a52):** DART's Rapier setup, input, loop,
first-person controller and voxel mesher copied in, with small changes
(own voxel palette in `data/voxels.json`, plain material instead of DART's
foam shader, `Mesher` type moved into `mesher.ts`). The game is now
`index.html`; the P0 page moved to `spike.html`. Contracts in
`src/core/types.ts`. One stub per role that works end to end: walk to a
bench, press E, the camera jumps to the bench and a steel tensile test runs
on the CPU solver. Checked in the browser.

**Swarm:** six agents on the Spark, briefs in `.swarm/briefs/`, cards in
`docs/plan/P1.md`, ownership in `.swarm/ownership`. Roles: look, player,
room, specimen, bench (worktrees `../materials-<role>`), and editor-scout
(a planner writing `docs/plan/editor-port.md` for P2). Merge order: look,
player, room, specimen, bench.

**Decided:** the room format is a subset of DART's Level format with the
same field names, so the P2 editor port can reuse DART's panels. Specimens
on a bench are drawn as scale models at a readable size.

## 2026-12-02: moved out of edu

The repo moved from `edu/tools/materials` to `~/Documents/GitHub/materials`
at Paul's request. edu will link to it later. No code changed.

## 2026-12-02: P0 solver spike

**Asked:** name the repo `materials`, use the Vite and TypeScript stack for
reuse (DART's map builder especially), WebGPU with a fallback, first
person with bench and bird's-eye cameras, scale models instead of giant
tests, no real liquids, an intern checklist with locked doors. Start P0.

**Built:**
- Repo scaffold copied from DART's config (Vite 8, TypeScript 7, three
  0.186.1, Vitest 5), DART's em dash and no-remote checks,
  `.swarm/preflight.sh` running `npm run check`.
- `data/materials.json` (11 materials, typical values) and
  `data/tuning.json` (solver tuning and calibration).
- `src/sim/`: lattice builder, CPU solver, WebGPU solver (`solver.wgsl`,
  the same step line for line), tensile and press rigs.
- `src/spike/`: test page with rig, material, size and solver pickers, a
  live stress-strain graph and speed readouts. `window.lab` hook for
  headless checks.
- 9 tests: lattice symmetry, steel E, stiffness ranking, glass snap, steel
  yield, clay squash.
- PLAN.md updated to draft 1 with every decision and the results
  (section 13).

**Decided and why:** spring lattice with mass scaling, because it is the
simplest thing that is stable in real time and shows yield, fracture and
squash with one rule set. Calibration numbers come from the CPU probe.

**Verified:** preflight green (build, 9 tests, dash check, no-remote
check). In the browser on this Mac: steel pulls, yields and breaks; glass
snaps at 47 MPa; a 32,768-voxel clay block squashes and bulges at about
9,300 steps per second on WebGPU; CPU fallback runs; no console errors.

**Not verified:** speed on an M1 MacBook Air; Safari and Firefox; the CPU
fallback on large specimens (too slow, by design).

**Next:** P1. Port DART's voxel volume, mesher and first-person
controller, one room, bench camera switch. Then P2, DART's editor.
