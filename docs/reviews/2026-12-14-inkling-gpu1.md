I've read the project (AGENTS.md, PLAN.md, HANDOFF.md top entries, tsc/tests/checks run). Here is the review.

---

# Review: materials: benches to things in action

**Branch:** `938744b` (feat(bench): add HL structures bending bench). Reviewed read-only. Commands run: `npx tsc --noEmit` (clean), `node tools/check-no-em-dash.mjs` (passes), `node tools/check-no-remote.mjs` (passes: "no remote fetches in 17 built file(s)"), `npx vitest run tests/sim/curves.test.ts` (43/43), and `npm test` once (67 files, 613 passed). `git status` clean except untracked `node_modules`.

## Summary

A voxel spring-lattice game for IB Design Technology: walk a first-person room of physics benches, pass checklist stations, pick a material, file evidence in a notebook, submit client jobs. The structure (sim / benches / training engine / notebook / editor) is real, pure, and heavily tested. The game is not yet playable: every line of story, task, brief and speaker is `[Paul]`, so there is nothing to react to. Phone is the weakest surface: the notebook is keyboard-only, the touch layer has only "Use", the start overlay still says WASD, and bench panels cover most of the rig. The owner's direction ("see properties and materials in action: bridges, helmets, vehicle shells, tools, furniture") is not built: nothing in the game builds or breaks an object.

## What works

- Clean layer separation: `src/sim/` (lattice, bend, smart, cut, stress, curves) is pure and headless-tested; `src/bench/` owns rigs/graph/camera/panel; `src/training/` is pure and drives stations/doors/jobs; the editor drives a save/play loop through IndexedDB.
- `src/sim/curves.ts` + `src/sim/bend.ts` are the right shape: calibration lives in `data/*.json` (`data/curves.json`, `data/tuning.json`, `data/materials.json`, `data/beams.json`), never in code.
- The P1-P3 mechanical benches (tensile, press, impact, hardness, bend) all read the material curves rather than owning their own shapes; the lab and the curves stay in agreement by construction.
- The training engine (`src/training/engine.ts`) is a real state machine: stations pass by check (run/answer/rank/item), doors unlock on items, benches unlock on requires, jobs become offered, events drive the HUD. It is covered by tests in `tests/training/`.
- The notebook is a real evidence loop: entries recorded per bench run, filter by family, sort, sort the jobs board by needs, evidence ticks per candidate.
- Tests prove real behavior, e.g. `tests/sim/curves.test.ts`: 43 assertions including "glass ≈ aluminium E", "steel 3x", "stainless > carbon fibre impact", "aluminium first by density", and "the voxels break where the curve does".
- The room editor is a real build tool: place prims/benches/lights/doors/start, paint the voxel layer, edit stations/jobs in `training/`, export/import JSON, save to IndexedDB, Play from the editor with an `?at=` start station.
- `npm test` green (613), `tsc --noEmit` clean, `check-no-em-dash` and `check-no-remote` pass. (`check-no-remote` failed once with ENOENT in this worktree before the first build; it passes now.)
- Good curriculum skeleton: 36 materials, hardness/ductility/thermal/electrical/smart/composites, jobs that force comparisons (bracket: tensile strength + density; lunchbox: food contact + recyclable + impact toughness). Jobs are solvable from the data (mild steel 400 vs 250 MPa and 7850 kg/m³ both fail; aluminium 310/2700 passes; PP 2 J, HDPE 2.5 J beat the 1 J bar; MDF fails the food-contact need).

## Problems

| Severity | Where | What | Evidence |
| --- | --- | --- | --- |
| High | `src/ui/index.ts` `buildTouch` + `src/game/main.ts` ~88 + `data/input.json` | The notebook (jobs board, evidence, data table, runs) is unreachable on touch. The touch layer has only a stick, a look zone and a "Use" button. There is no "notebook" action, no pause, no settings button on phone. | `buildTouch` (search "lab-btn", lines ~118-135) appends only stickZone/lookZone/useBtn; `input.wasPressed("notebook")` exists and is keyboard-only; the start overlay text says "N for the notebook" |
| High | `src/ui/index.ts` `buildTouch` + `src/ui/ui.css` `.lab-btn` | The start overlay advertises "use, jump, sprint" buttons that do not exist. On a phone there is no jump/sprint/dash button, and the "Use" button is the only one. | `src/ui/index.ts` `buildTouch`; `src/game/game.css`/`src/ui/ui.css` have one `.lab-btn` style |
| High | `src/game/main.ts` ~62-114 + `src/game/game.css` | The status line and start overlay are unconditional: they always say "WASD to walk, E at a bench, N for the notebook", even on a phone. No touch variant. | `status.textContent = "Click to look around. WASD to walk, E at a bench, N for the notebook."` (unconditional) |
| High | `data/rooms/training.json` | The whole story is `[Paul]`. Every induction line, every station start/pass line, every job brief, every `title`: nothing to react to. The game cannot be played by students today. | `induction`, `lines`, `stations`, `jobs`, `checklist[*].title` all `[Paul]` |
| High | `src/level/build.ts` + `data/beams.json` + `data/rooms/training.json` | No "thing in action" exists. The voxel layer paints decor (safety-yellow boxes), not a destructible structure. The room's `shell`/`prims` are fixed solid. The voxel layer is a fixed-position `VoxelVolume` collider, never simulated. The bend/testbed/drop/projectile/layup/smart benches are single-coupon rigs, not objects you build, load and break. | `buildFacility` builds prims as fixed boxes and voxels as `VolumeMesh` + collider; `data/beams.json`: 16-voxel sections, 32-voxel span; `data/rooms/training.json` has no bridge/helmet/shell/furniture object |
| Med | `src/bench/bench.css` :49 `@media (min-width: 700px)` + `src/hud/hud.css` :13 | On phone the bench panel (`max-height: 46vh`) covers most of the rig; HANDOFF open items confirm. HUD card + subtitle (bottom 45%) + checklist toggle = most of the 3D view gone. | HANDOFF.md top entry "Open" bullet; `bench.css` line 49 |
| Med | `src/notebook/rows.ts` `evidenceFor` vs `src/notebook/jobs.ts` `submitJob` | The evidence tick list in the jobs board is not filtered to the needed bench kind. A press entry ticks for a tensile need, and the submit can still fail; the tick does not predict success. | `rows.ts` `evidenceFor(entries, pick)` filters only by `subject`; `submitJob` filters `e.kind === need.kind` separately |
| Med | `data/rooms/training.json` stations vs jobs | The bend/projectile/testbed/drop/layup/smart benches have no stations and no jobs. A player who passes `mechanical` unlocks these benches, but the checklist has nothing to do with them and the jobs board never asks for them. | stations: weigh, melt, expand, conduct, resist, corrode, pull, squash, strike, dent; no station maps to bend/testbed/drop/projectile/layup/smart |
| Med | `src/hud/index.ts` line 13 (`readonly busy`) + line 284 (`get busy()`) | `busy` is declared and never used. `lockAllowed` (`main.ts` ~62) checks only `benches.active` and `notebookView.open`, not the card/checklist state. | grep `busy`: only declaration at line 13 and getter at 284, no call sites |
| Med | `src/editor/editor.css` | The editor has no mobile layout: fixed left sidebar + right panel, no media queries, no touch tools. It is unusable on a phone. | grep `@media` in `src/editor/editor.css`: no hits |
| Med | `src/game/main.ts` ~26 | `?unlock=1` and `?at=` are production URL params. Anyone who types them in can skip the checklist. | `const params = new URLSearchParams(location.search)`; `const unlock = params.has("unlock")`; `at` handled at the top of `main.ts` |
| Med | `src/bench/options.ts` SIZES | Bend: `[32]` voxels only, one span, 1 size. Drop: one size. Container: one size. Layup: one size. Projectile: 4 sheet thicknesses but no area/rate options beyond that. Less replayability than intended for a structures/helmets lesson. | `SIZES` table; `docs/requests/*.md` notes size/config gaps |
| Low | `src/game/game.css` | `status` is `white-space: pre` in a 13px dim line; on a phone it wraps or clips and collides with the subtitle at bottom 45%. | `#status` rule |
| Low | `src/ui/ui.css` | Touch "Use" button is 76 px at bottom-right, sitting over the 55% look zone; the look zone has no visible affordance. No sprint/dash. | `.lab-btn` / `.lab-look-zone` rules |

## Tests

What proves real:

- `tests/sim/curves.test.ts` (43 tests): the benches read back the table values; ranking tests (glass≈aluminium E, steel 3x, stainless > carbon fibre impact, density ordering); voxel break matches the curve. This is the strongest test file; it proves the rigs actually read the material table, not just own their shapes.
- `tests/bench/readouts.test.ts`, `tests/bench/heat.test.ts`, `tests/bench/graph.test.ts`, `tests/bench/rows.test.ts`, `tests/bench/p5.test.ts`, `tests/bench/p6.test.ts`, `tests/bench/benchtop.test.ts`, `tests/bench/scratch.test.ts`, `tests/bench/camera.test.ts`: the graph math, readouts, heat/multimeter formatting are tested against grid cases, including edge numerics.
- The lattice, debris, smart, and smart-materials tests in `tests/sim/*` (613 total): the bend theory (plastic modulus, brittle snap), the debris island/release logic, the harden/soften curves, the stress toggle, the cut logic.
- `tests/training/*`: engine state machine tests (item unlock, door props, station pass by check, jobs offered, rank stations never start in the listed order).
- `tests/notebook/*`, `tests/hud/*`: pure row/filter/sort logic, checklist rows, rank start ordering.

Weak / circular:

- Several readout tests pin exact constants from the code, e.g. `peakStress(...).toBe(300)`, `strainAtBreak(broken).toBe(0.45)`. These are tautologies if the formula or the constant changes only in the code; the curves test is the only one that ties the bench to the materials table.
- The `scale` "weigh" pass uses the `run` check, which can pass on any finished run; the measure itself is `density` from the scale, so the pass does not verify the student actually measured it correctly.
- The `?unlock=1` and station `run`-kind pass checks do not verify the player's actual measured value. Stations use 20% tolerance for answer passes, which is the right shape, but the "run" pass checks don't check anything.

Missing:

- No test that the bending theory (3D) lives next to the lattice: only the curve is checked; the actual lattice run on a bend rig is not validated headless.
- No test that the graph window/axis labels stay in range for the new readouts.
- No end-to-end test of the game boot (canvas, first frame, pointer lock, bench entry); `?diag` exists in code but no test runs it.
- No test that the notebook entries round-trip into the evidence submit (submitJob with ticked entries vs. unticked).
- No test that the editor play-from-editor `?at=` param starts the station.
- No test that the phone/touch layout for the bench panel and notebook view collapses correctly. The game has no layout tests at all.

## From benches to things in action

Paul's direction: the benches are not the endgame. The endgame is students seeing properties and materials in action: bridges, helmets, vehicle shells, tools, furniture, with a fun style like Teardown (do not copy the game's name, art or levels).

| Thing | Properties seen | Scene | Code that could carry it now | Missing pieces |
| --- | --- | --- | --- | --- |
| Bridge | stiffness, toughness, strength, ductility | Break the bridge, see where it failed, reload | `src/sim/bend.ts` (theory: Mc=I x yield, plastic modulus, brittle snap), `src/sim/lattice.ts`, `src/debris/index.ts` (release at break), `src/specimen/bend.ts` | No lattice bridge bench (only 32-voxel span, 1 section); no connected-part lattice (one rig at a time); no way to place a bridge in the room; no loads/vehicles; no break-and-analyse view |
| Helmet | impact, toughness, hardness | Drop a helmet, see where it dents, look at the impact curve | `src/sim/curves.ts` impact curve, `src/specimen/index.ts` rig assembly, `src/debris/` (chips), `src/bench/panel.ts` (impact table) | No helmet rig; the impact rig only throws 1-size 4x4x22 voxels; no helmet-specific readout (e.g. energy absorb, dent depth); no helmet model to wear |
| Vehicle shell | stiffness, ductility, toughness, mass | Push a door/shell, see crumple | `src/debris/` (body pieces), `src/sim/lattice.ts`, `src/sim/cut.ts`, `src/sim/stress.ts` | No vehicle-shell rig at all; the testbed is a footing+block, not a shell; no mass display; no crumple mode |
| Tools | strength, hardness, ductility, thermal | Strike and pry a tool, see where it bends | `src/sim/bend.ts`, `src/bench/readouts.ts` (stiffness estimate), `src/sim/experiments.ts` `bendTest`, `src/sim/curves.ts` | No tool rig; the bend bench is a 32-voxel cantilever, not a pry bar; no scratch/impact/tear; no readout of "stress at handle" vs "stress at tip" |
| Furniture | stiffness, hardness, toughness | Stand a chair, push it to failure | `src/sim/curves.ts`, `src/bench/readouts.ts`, `src/specimen/index.ts` | No furniture rig; the press/press-test is a block, not a chair-frame; no "push a frame" load mode; no display of which joint fails |
| Better ideas | density, hardness, electrical, smart, thermal | Compare a helmet against an egg shell, or a mattress against a trampoline | `src/sim/smart.ts` (piezo, photochromic, nitinol), `src/sim/cut.ts`, `src/sim/stress.ts` | No smart-material rig (only the `smart` bench with behaviour selects, not a third-person test); no compare-two-materials mode; no "build vs. sample" mode; no mobile and 2D-from-above mode |

What is shared across all of them:

- A lattice at h=0.005 with 20-60k active voxels is already stable on CPU; WebGPU is the fast path. That is enough for a bridge (~5k voxels), helmet (~2k), or shell (~5k). The physics is not the blocker.
- The lattice has no connected-part joints. `findIslands` is used for debris release, not for "a screw joins these two halves". Joints would need a rigid-body or articulated-mesh concept that does not exist yet.
- The editor cannot place a destructible object. `src/level/build.ts` builds the room from prims/voxels/models; the voxel layer is decor, never physics. There is no "place structure" tool.
- The "room" is a single-purpose facility: shell + prims + lights + voxel decor + benches. No physics-breakable content is in the room at all.
- The graph and readouts in `src/bench/readouts.ts` cover single coupon tests (tensile/press/impact/hardness, etc.), not "show me the failure point". `src/sim/stress.ts` exists but is not shared with the notebook detail.

## Next steps

One agent per step, 1-2 lines each. Estimates are order-of-magnitude, not commitments.

1. Touch parity for the notebook: add a "Notebook" button and a "Pause" button on the touch layer; make the start overlay and status line touch-aware. (~1 day)
2. Phone bench panel: replace the `46vh` max-height with a compact mode (smaller graph, collapsible, or dock-below-viewport) so the rig is never covered. HANDOFF's open item is the right place to start. (~1 day)
3. Endgame shape: carve one "things in action" bench: a bridge test that takes a lattice-built beam, a section, a load, and breaks it. Lattice already at `src/sim/lattice.ts`, `src/sim/bend.ts`, `src/debris/`. (~3 days)
4. Editor place-structure tool: a "bridge" or "object" tool that places a lattice-built lattice-bridge in the room, not just a voxel layer. (~2 days)
5. Connected-part joints: a simple screw/bolt lattice coupling so a bridge of two halves stays together until broken. Needs a small new module. (~2 days)
6. Jobs and stations for the bend/testbed/drop/projectile/layup/smart benches: either real stations, or a clear "open lab" item that unlocks them after `mechanical`. (~1 day)
7. Filter the evidence tick list to the needed bench kind in `jobs.ts` (and the tick UI), so the tick predicts the submit. (~half day)
8. Station "run"-kind pass: verify the player's measured value, not just that a run finished. (~half day)
9. `?unlock=1` and `?at=`: hide the production URL params behind a dev flag, or drop them. (~half day)
10. Tests for the new lattice rigs: verify the lattice-built bridge, helmet and shell show the right failure at the right load. (~2 days)

## Not checked

- No browser run. I did not boot the game, click the bench panel, or screenshot. Layouts above are reasoned from CSS and the code.
- No touch/device run; the touch layer is reasoned from `src/ui/ui.css` and `buildTouch`.
- No WebGPU run. `npm test` uses CPU headless tests only.
- No device-paired physics run (GPU vs CPU in parity).
- The `?.at=` and `?unlock=1` production URL params were verified by reading, not by running.
- I did not inspect the `.swarm/worktrees/*` other checkouts (the benches are being built in another worktree, by design). This review's "benches" findings are for the code that exists in this worktree.
- Audio does not exist yet; the `Line.audio` field is supported by the type but no files are shipped, so the subtitle fallback is the only path.
- Dev-server hot reload, worker build, theme variants, and P9 CAD loading were not checked.
- The 2026-12-08 HANDOFF entry's "expansion rig wires the rig to the bending bench" line is not verified.

A final note on Paul's `[Paul]` placeholders: all story lines, task text, briefs and speaker names remain `[Paul]`. The game cannot be played as-is. The structure above is ready to absorb them.
