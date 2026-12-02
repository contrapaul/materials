# HANDOFF

Newest entry first.

## 2026-12-02: P2 map builder merged

**Asked:** start P2.

**Lead skeleton (9a70179):** `editor.html` and `src/editor/main.ts`;
contracts in `src/editor/types.ts`; `FacilityDoc` with snapshot undo
(`src/editor/doc.ts`, tested); rooms in IndexedDB (`src/core/room-store.ts`);
built meshes carry `userData.entry`; the game reads `?room=` and links back
to the editor. Task cards in `docs/plan/P2.md`.

**Swarm:** view and panels and the p3-scout planner on the Spark (back up),
place, voxel and files on the V100s. All merged; 110 tests.

**Lead fixes:** `PickHit.eye` so new benches face the camera (place role's
request); a ceiling cut-away in the editor view; voxel paint rounding and
repaint duplicates; three control labels that wrongly carried `[Paul]`.

**Checked in the browser:** editor opens inside the room with markers;
placing a press bench and painting voxels through the tools; Play opens the
stored room in the game; the new press bench runs clay on WebGPU to the
end. Zooming out hides the ceiling.

**Not verified or open:** transform handles were checked by the view role,
not by me; the bench was entered through its API because the start overlay
needs a real pointer lock; the press panel shows tensile readouts ("strain
at break", stiffness) and its peak was recorded at zero strain, which P3
should fix. `docs/plan/P3.md` is the p3-scout's draft (5 cards); the lead
has not reviewed it yet.

## 2026-12-02: P1 merged

**Asked:** merge the swarm's work when done; carry on with lead tasks; use
the V100s too.

**What happened:** the Spark went unreachable 9 minutes into the first run
(ping works, SSH hangs; it needs a restart). All six roles were relaunched
on the two V100 Q4 servers (ports 8082 and 8083) and finished in 2 to 28
minutes. Merged in order look, room, specimen, bench, player; preflight
green after each, 57 tests at the end. The editor-scout plan is committed
as a draft in `docs/plan/editor-port.md` (its merge-order line does not
match its card names; tidy before P2).

**Lead fixes after merge (88736bb):** the bench started a GPU batch every
frame without waiting for the last one, and reused one params object for
every step of a batch (wrong for the press). Stiffness now reads E from the
elastic samples in GPa; break strain stays blank until the load drops.
The crosshead eases in over `rampSteps` (data/tuning.json).

**Solver findings:** dog-bone specimens (`shoulder` option, off by default)
and the start-up ramp both left steel breaking next to the grip at about
540 MPa. PLAN.md open question 2 has the details and next ideas.

**Checked in the browser:** the room with prims, stripe, lights and voxel
blocks; the start overlay; the tensile bench panel running steel on WebGPU
with no console errors (before the player merge).

**Not verified:** the bench after the player merge (the start overlay
needs a real pointer lock, which automation cannot take); frame rate (the
preview pane was throttled to about 1 fps); touch controls on a phone; the
early E reading (340 GPa at 0.02% strain) settling toward 200 over a full
run.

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
