# Review: materials

## 1. Summary

A 2-3 week old voxel lab teaching IB Design Technology. The structure is good: pure `src/sim/`, tuning in `data/*.json`, seeded randomness, debris caps, and a `CpuSolver`/WGSL pair that is genuinely line-for-line the same step. Preflight green (tsc, build, 613 tests in 67 files, no em dashes, no remote fetches). The mechanical benches now read material curves and use the lattice only for show; that is honest and tested, but it has left the old calibration tests testing the curve rather than the lattice, and the project has no automated proof that the GPU and CPU solvers still agree. The weakest area is that Paul's direction ("things in action") is unaddressed: every bench shows a specimen cut where a curve breaks, so whole destructible objects (bridges, helmets, shells) are not yet builtable, and nothing enforces a lattice budget.

## 2. What works

- `src/sim/cpu.ts` and `src/sim/solver.wgsl` are the same step, verified line by line: same bond set, same squeeze/soften/yield/break logic, same out layout, same damage/press/temperature handling, same sphere/ball push. The WGSL uses `select` in exactly the places the CPU uses a ternary, with matching polarity. Good.
- The mechanical benches are now honest about what they are: `src/sim/curves.ts` builds each curve from the table, `curveReader` never drops a corner (`src/sim/experiments.ts` ~line 200), and the numbers are tested to read back within 2-5% (`tests/sim/curves.test.ts`). Shape parameters live in `data/curves.json`, values in `data/materials.json`.
- Scale, expansion, hotplate conductivity, furnace melting, multimeter resistivity and the testbed still run the lattice for real, and the tests (`tests/sim/models.test.ts`, `tests/sim/heat.test.ts`, `tests/sim/calibration.test.ts`) are genuine headless lattice checks.
- `src/sim/islands.ts` (true-mass rescale for released pieces), debris caps (`data/debris.json`: 64 pieces, 4,000 voxels, 1,500 grains), seeded crumble/break-row (`bondNoise`, `prng`), no `Math.random` in sim or render code, and `src/sim/` never imports the DOM. `bend.ts` computes I, furthest fibre and plastic modulus from the voxel rows with tested closed forms (`tests/sim/bend.test.ts`, "I = b d^3/12 and Zp = b d^2/4").
- Preflight runs before/after and is green. The whole facility is data-driven (rooms, curves, beams, smart, scratch, debris).

## 3. Problems

| Severity | Where | What is wrong | Evidence |
|---|---|---|---|
| High | tests/sim/tests.test.ts:16-44 | The P0 tensile calibration tests now read curve output, not lattice behavior. `tensileTest` reads the curve via `curveReader` (`src/sim/experiments.ts` read()), and `measureE` (`tests/sim/tests.test.ts:17`) then measures `stress/strain` of the curve, which is E by construction. "Glass snaps near 50 MPa" and "steel yields" assert the curve does what the table says, not that the lattice reproduces it. PLAN.md 3.4's "30k voxels at 60fps" calibration claim is stale relative to 3.6. | tests/sim/tests.test.ts:17-44; `read()` in experiments.ts (stress = `curve.stress(e)`); preflight green while proving nothing new. |
| High | tests/ (none) | No automated check that the GPU and CPU solvers agree. "Same step" is enforced by comment and matching struct layouts, not by a test. A silent drift in `solver.wgsl` (e.g. squeeze polarity, heat temperature for held nodes) would pass the whole suite. | grep for `GpuSolver`/`createGpuSolver` in tests returns nothing. |
| Medium | src/sim/experiments.ts:1-1335; src/sim/lattice.ts | No hard lattice size cap or budget. Spike showed 32,768-voxel press at ~9,300 steps/s and 3,456-voxel bar at ~27,000 (PLAN.md 13), but nothing stops a rig or an editor-built specimen from growing past that; the only caps are debris (64 pieces / 4,000 voxels), not the lattice. | `src/sim/gpu.ts` (MAX_STEPS_PER_BATCH 512, no size limit); buildLattice has no rejection. |
| Medium | data/materials.json (rows) | Table values that need a handbook pass: borosilicate E 64 (actual ~82 GPa); polystyrene foam E 0.005 GPa / yield 0.2 MPa (plausible but unverified); acrylic impact 0.15 J and polycarbonate 5 J look low vs real notched-bar Charpy (~1-5 J and ~20-60 J); rubber elongation 0 (physically wrong: 100-800%; works mechanically because it makes the curve "brittle" with breakStrain = UTS/E = 2.0); PZT resistivity 1e10 (should be ~1e12-1e14 for a ceramic). Also `PP` elongation 0.5 and `HDPE` 0.5 (HANDOFF flags plastic elongations as understated). | materials.json rows 5, 10, 27, 26, 32-35, 36. |
| Medium | src/sim/curves.ts:78-95 | The impact curve's `limit` load is `impactConstraint` (2.0) x flow x width x ligament^2 / span, i.e. ~3x the three-point-bend brittle-beam theory (F = 4σI/(cL) = 2/3 σ b d^2 / L). The area under the curve is exactly J, so the energy is right; the peak load is not theory-checked and for steel reads 9;142 N. | impactCurve for steel: P=max(limit,...) = 9142 N; beam theory gives ~5.4 kN. |
| Medium | src/sim/curves.ts:14-46 (tensileCurve) | The neck region only falls to `frac` (0.75 x UTS, or yield) before breaking, so the bar "breaks" at ~0.75 UTS, never at zero. Fine for the numbers table, but the neck curve does not look like a real mild-steel shape and the break strain measure (`breakStrain` in results.ts, load < 0.1 peak) returns the last sample, not the physical break. | curves.ts:14-46; breakStrain test expectation uses `breakStrain` as "the sample strain where stress < 0.1 peak" |
| Low | src/training/measures.ts:55-62 | `compressiveStrength` parses as `(s.strain < last) ?? 0`, so the `?? 0` is dead code and the intent ("lifting off" break) works by accident. Fragile, works today. | measures.ts:52-56 |
| Low | src/sim/experiments.ts (god-file) | 1,335-line file covering 13 rig kinds (tensile, press, impact, hardness, scale, furnace, expansion, hotplate, multimeter, testbed, drop, projectile, container) and the curve reader. Not a bug; the rigs are independent closures, but a future change to one rig's `next()` risks breaking another. Split along the obvious rig-kind boundaries. | experiments.ts:1-1335 |
| Low | PLAN.md 3.6/3.7 vs PLAN.md 3.4 | The calibration section (3.4) still says the lattice gives the numbers (E within 25%), and the old tests still claim calibration against the P3 rigs. The plan is not updated to state that five benches now read curves. | PLAN.md 3.4 vs 3.6; HANDOFF 2026-12-14. |

## 4. Tests

**Real and worth keeping:**
- `tests/sim/calibration.test.ts`: scale density per material within 1% via the lattice; mass scaling inside the table. Real.
- `tests/sim/heat.test.ts`: expansion coefficient within 2% (lattice read), hotplate conductivity within 5% (heat-flow read), furnace melting at 800/1200/1600/1600 C, meter resistivity within 1%. All real lattice checks.
- `tests/sim/curves.test.ts` "every bench material reads back its table values" and the voxel-break wet tests (steel bar two pieces, glass impact splits at the notch, concrete crumbles, steel block stays whole): real, and they exercise the whole pipeline (rig + solver + cut + islands).
- `tests/sim/bend.test.ts`: sectionProperties closed forms, all five sections on every bench material (stiffness/peak/safety factor within 3%), unsafe-section ranking, glass snaps in two / steel stays one piece under the solver. Real.
- `tests/sim/scratch.test.ts`, `tests/sim/models.test.ts`, `tests/sim/islands.test.ts`, `tests/sim/projectile.test.ts`, `tests/sim/smart.test.ts`: real.
- `tests/sim/islands.test.ts`: true-mass energy conservation on release (kE at inertial mass = kE at true mass). Good, proves the debris rescale.
- The `dry()` helper in `tests/sim/curves.test.ts` (readings through the rig without the solver) is a legitimate way to test `measuresOf` and the curve knots.

**Weak or circular (tests that restate the code):**
- `tests/sim/tests.test.ts` (P0 calibration): `measureE` measures the curve's slope, which is E by construction. "Glass snaps near 50 MPa" reads the brittle curve's peak, which is the table's UTS. "Steel yields" checks that the curve is non-elastic at 2% strain and above 250 MPa at 7.5% (true by construction). These prove the rig steps and reads, not the lattice.
- `tests/sim/curves.test.ts` "glass is about as stiff as aluminium" (via dry()): compares table E values, so it proves the table, not the rig. The wet tests (voxels break) are what actually check the rig.
- `tests/sim/bend.test.ts` "stiffness = 48 E I / L^3" and "snap load = 4 U I/(c L)" with hardcoded closed forms are correct physics, but they restate the implementation exactly as written. Keep them as physics-shape checks but do not count them as calibration against the table of measurements.

**Missing:**
- GPU-vs-CPU comparison (see problems table).
- A hard-cell-count/frame-budget guard test (e.g. "a 60k-voxel specimen fails with a clear error").
- Any test that a ductile tensile bar visually necks at its gauge (the HANDOFF note says steel necks near the top grip and the cut lands there; no test pins this).
- The impact curve's `P = max(limit, 2J/impactMaxTravel)` branch is never tested for a material whose J exceeds the elastic threshold; only "the area is J" is tested.

## 5. From benches to things in action

The current game is a rig per material: a bar that stretches or breaks, a block that squashes or crumbles, a plate that dents. Nothing builds an object, holds parts in joints, or lets the player choose what to test. That is the design gap; a small amount of new infrastructure plus a few new rigs can close it.

| Target | What the player would see | Scene | What the current code could carry it | What is missing |
|---|---|---|---|---|
| Bridge | A voxel truss/beam spanning two banks; chords and webs crack; beam section is the bend material; measure mid-span deflection and the snap load vs the working load like the bend bench | Scale-model bed, bird's-eye camera, a voxel truss (not a solid plate) | `buildLattice`, `Experiment`/`curveReader` pattern, `cutPlane`, debris release, `planRelease`. The bend curve already does I and collapse load; reuse `bendCurve` for span/section. | A joint/pin model (truss chords and diagonals as separate parts joined at nodes). Lattice has only isotropic bonds; a truss needs either per-axis bonds or a 2D skeleton. No building tool today; equipment is placed, the specimen is not. |
| Helmet | A shell with a curvature, dropped in or hit by a ball; dimple inside, energy read; panel "absorbed, dent, through" like the projectile bench | Drop tower or projectile bench, a curved shell (lathe of voxels) | `projectileTest` (rigid ball + sheet + energy + dent) is the closest prototype. Debris release already handles a shattered shell. | A curved shell geometry (no shell/lathe primitive; only box grids). Panel reading shell energy + dent vs. flat plate. |
| Vehicle shell | A longer curved shell; stretch+dimple+buckle under a ball or a press; "dent" and "energy absorbed" like projectile | Projectile bench, wide shell | Same as helmet: `projectileTest` already measures absorbed/dent/exitSpeed. | A 2D or 3D shell voxel primitive; panel for "maximum dent depth", not just "dent mm"; a buckling mode (flat plate buckle) would need the curve approach or a real buckling rule. |
| Tools | A wedge/indenter driven into an anvil or a material: groove width from the hardness rule, scratch test already exists. Hammer: drop of a head on a block, read peak load/energy. | Hardness/anvil bench, a tool rig that moves | `scratchTest` is a rule-based prototype (`w = sqrt(8F/(pi H))`). `dropTest` is a real-energy prototype. `pressTest` for hardness/indent + a "hammering" rule. | A tool rig with a moving driver (the projectile rig is the best template). Panel "notch width" for wedges; "peak load" for hammering. |
| Furniture | A shelf or chair under a load: carried live by the lattice so a weak joint or section cracks. Stiffness + collapse load like the bend bench. | Open lab, voxel furniture (table, shelf, chair with a voxel leg) | `bendCurve` already covers beams; `testbedTest` covers supports/foundations; debris + islands for broken legs. | Player-mode specimen builder; a voxel "furniture" preset (bench already supports square/plank/I/box sections); a panel for yield/collapse. |
| Better ideas | Foundations (done), drop tower (done), hot plate (done), projectile (done): add a "foundations with different soils" (already), a "shell denting" bench, a "rivet/bolted plate" joint test, a "foundations under building" (already), a "burn test" (flammability is a rule bench, not voxel), a "spring lattice bend" at the 80k-voxel scale. | | | |

Common to all: a builder. The map builder builds the facility (rooms) but not specimens; equipment is placed but the specimen is chosen from a fixed table of rigs. A "build an object" mode (a simple voxel lathe or a section/span table) is the unlock.

What of the engine can carry it:
- Lattice/bonds: yes, any VoxelGrid works; `breakScale` exists and `cutPlane`/`crumble` exist for curve-driven specimens.
- Debris: yes, caps exist (64 pieces / 4,000 voxels / 1,500 grains); whole-piece rendering works (the 2026-12-08 fix).
- Rapier pieces: yes, boxes or compounds; no per-voxel collider past 64 voxels.
- Experiment/read pattern: yes, generalizes.
- No joints between parts: the lattice is one body. A bridge is a voxel body with one material; it cannot snap into a truss with two chords.
- No building tool: a specimen is built by a rig, not by a player.

## 6. Next steps (in order)

1. Delete or rewrite the P0 tensile calibration tests in tests/sim/tests.test.ts so they test the curve honestly (or are marked as curve checks) and do not claim the lattice reproduces E. Keep the real latent test: one or two latency checks of the lattice against a table for a chosen angle (e.g. "steel E within 25% of 200 GPa" from a coarse lattice pull, the original PLAN 3.4 target, with the current lattice).
2. Add a GPU-vs-CPU test: same lattice, N steps, compare positions and out to within a tolerance; add to CI. This is the "same step" guard.
3. Data pass on the table: fix borosilicate E to ~82 GPa, rubber elongation to a real non-zero value or remove the "brittle" path for rubber, acrylic/PC impacts to a defensible handbook range, PZT resistivity to ~1e13, PP/HDPE elongations to the handbook range; flag remaining rows for Paul's review.
4. Add a lattice size guard: reject or warn clearly when a specimen exceeds ~60,000 voxels (or a documented budget), so the lattice does not silently degrade past the frame-rate target.
5. Whole-object fracture mode: allow a rig to read the lattice's own bonds for a 3D specimen (breakScale < 1 for the breaker). Start with a small bridge/helmet scene and a voxel cut at the weak point. This is the "things in action" step.
6. A small "helmet/shell" prototype bench: a shallow curved shell + ball + energy readout (reuse projectileTest pattern), with a panel "absorbed, dent, through", debris release, and a wet voxel-break test. Prove believability before adding more scenes.
7. Section 3.8-style plan note: state in PLAN.md (or specs/) what whole-object scenes need: joints, a specimen builder, a whole-object panel, a size budget, real fracture. Make it the next deliverable, not the curve approach.
8. Bend/melt/plastic press: add a small test that a ductile press block actually bulks up and bulges plastically (currently `tests/sim/tests.test.ts` clay bulges) for 2-3 ductile materials, with a documented expectation.
9. MeasuresOf/bend panel: add a safety-factor sanity test (SF = failure load / working load, and the ranking by working load for a fixed section) via the existing measures, not by hand.
10. Mechanics sketch (no code, just plan): a 2D lever/gear/pulley bench with energy conservation, a velocity ratio readout and an efficiency readout, built as a rule-based rig (like smart.ts) because the HL mechanisms curriculum is rule-shaped, not voxel-shaped. Leave the artifact for the builder to implement.

## 7. Not checked

- Browser WebGPU behavior (no browser pane inspection; color/turning/frame rates are not verified by this review).
- All 613 tests pass; this review ran only the full suite once (preflight, 71 s) and tsc via the build.
- WGSL/CPU fidelity in the GPU context: the only fidelity argument is line-by-line reading; there is no runtime GPU comparison test (that is the finding, not a miss).
- `data/smart.json`, full smart bench behavior, and the map-builder code paths (`src/editor/`) are not deep-reviewed.
- Debris landing/Rapier colliders behavior in the browser (rapier3d 0.21 wasm, instanced mesh, caps) is verified by typecheck and unit tests, not by a live spin-up.
- The full mechanisms bench being built in another checkout is not reviewed, per the brief.
