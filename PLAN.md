# Materials: planning document (draft 1)

Repo `materials`, at `~/Documents/GitHub/materials`. The edu site links to it from `edu/tools` once it is deployed. The in-game title is **[Paul]**.

A browser game and teaching tool. The player is an intern at a materials
testing lab who has to finish basic training. They use simulated test
equipment (tensile tester, press, Charpy pendulum, hardness tester, furnace)
and then go off script: scale models of bridges and buildings on different
foundations, dropping things, heating things, and seeing what fails and how.

This is a living document. **[Paul]** marks creative content that is Paul's
to write. **Proposed** marks a suggestion to accept, change or cut.
**Open** marks a question that must be answered before the part it affects
is built. Decisions move to section 12 with a date.

---

## 1. Goals and non-goals

**Goals**

- Every property named in A3.1 and B3.1 (and the A3.1 expansion draft) can be
  seen, tested or compared in the sandbox. Coverage table in section 4.
- Real time. A test runs at interactive frame rates on a student M1 MacBook
  Air in Chrome. Nothing waits on a "Run" button the way EasyFEA does.
- Numbers that are right in order of magnitude and right in ranking. Steel
  is stiffer than aluminium, which is stiffer than nylon, by about the right
  ratios. Students can use them to compare and pick the best fit for a
  product.
- A map builder, so Paul can build the facility and test elements directly,
  and so new rooms and tests are data, not code.

**Non-goals**

- Engineering-grade accuracy. This is for play and learning, not a gospel
  truth. The UI says so (section 9).
- A general physics engine for arbitrary student CAD imports.
- Student-built objects in version 1. A bridge builder and other build tools
  can come later (decided 2026-12-02).
- Real liquids and gases (decided 2026-12-02, see 3.5).

---

## 2. Player experience (story, script and voice acting [Paul])

Paul writes and voices the whole facility, including the onboarding
tutorial. The audience is DP, but the game should make sense and be fun for
grade 9 and 10 students who find it.

**Intern checklist (decided).** A checklist guides the game. Doors stay
locked until conditions are met:

1. Material properties first (physical: density, thermal, electrical,
   hygroscopy and so on).
2. Chemical testing opens when material properties are finished (corrosion,
   reactivity, flammability).
3. Mechanical testing opens when material and chemical properties are both
   finished (tensile, press, impact, hardness, fatigue).

Checklist items, door rules and their pass conditions are data (JSON), so
Paul can set them in the map builder. Wording [Paul].

**Cameras (decided).** The player walks the facility in first person and
does most things that way. Some tests switch camera: scale-model tests
(bridges, buildings) use a bird's-eye camera, and some benches lock to a
bench view. Each station names its camera in its data.

1. **Induction.** Arrive at the lab, safety briefing, meet the supervisor
   [Paul: name, character]. Learn camera and hands.
2. **Basic training.** One station per standard test, each a short guided
   task with a pass condition: "find the yield point of sample A", "rank
   these three by toughness using the pendulum".
3. **Open lab.** Same equipment, no script. The fun tests live here: the
   hydraulic press on anything, scale-model buildings and blocks on sand,
   clay, concrete and a timber raft, a drop tower, a furnace.
4. **Client jobs.** A request arrives ("we need a bracket for a cold store",
   "a pan handle"), the player tests candidates and submits a pick with
   evidence. This is where B3.1 selection lives (requirements, aesthetics,
   cost, availability, environmental impact, secondary research).

Every test writes to a lab notebook (graph, numbers). Saved for the player
on their own device only: no export, accounts or class tracking (decided
2026-12-02).

---

## 3. Simulation approach (Proposed)

The hard requirement is "real time and believable", not "accurate". That
rules out the EasyFEA approach (a linear static solve, then a picture) as
the main engine: it cannot show fracture, plasticity, crushing or flow.

### 3.1 Recommendation: voxels as a particle lattice

Each voxel is a node with mass. Neighbouring voxels are joined by **bonds**
(face, edge and corner neighbours). Each bond is a spring with:

- stiffness from Young's modulus,
- a yield strain: past it the bond's rest length creeps (plasticity),
- a break strain or energy: past it the bond snaps (fracture),
- separate tension and compression limits (concrete, cast iron, glass).

Integration is position based dynamics (XPBD) on the GPU or in a worker. It
is stable at large time steps, handles contact cheaply, and is the method
most real-time destruction demos use. A tensile bar, a crushed can, a
cracked beam and a sinking foundation are all the same solver with
different bond rules.

Material behaviour then falls out of a short property table:

| Behaviour | Bond rule |
|---|---|
| Stiff vs flexible | spring stiffness |
| Elastic vs plastic | yield strain; plastic bonds take a new rest length |
| Ductile vs brittle | large vs tiny gap between yield and break |
| Tough vs not | energy a bond absorbs before breaking |
| Hard vs soft | surface bonds resist indentation; drives the hardness tests |
| Tension vs compression strength | different break strains each way |
| Density | node mass |
| Granular (sand, gravel, soil) | no bonds, friction only, or weak bonds that break and do not reform |

Thermal and electrical properties run on the **same grid** as a separate,
cheap field (heat diffusion per voxel). Heat lowers yield strength, melts
voxels past the melting point, drives thermal expansion and triggers
shape memory. Smart materials are rules on top: piezo voxels report a
voltage from strain, photochromic voxels change colour under a UV lamp,
MR/ER fluid voxels change viscosity in a field.

### 3.2 What is reused

- **DART (`~/Documents/GitHub/dart/src/voxel`)**: chunked volume, greedy
  mesher in a worker pool, `carveSphere`, island detection (pieces that come
  loose become debris), the materials table as JSON. That covers surface
  damage, carving and collapse. What DART lacks is stress: today a voxel
  breaks by hardness alone. The lattice above adds that.
- **DART editor (`src/editor`)**: the starting point for the map builder
  (section 5). Same doc format, outliner, inspector, play-in-editor.
- **EasyFEA (`edu/tools/easyfea`)**: its materials data, its accuracy test
  cases (beam deflection by hand calculation) and its challenge format.
  Optionally, EasyFEA's solver as a "slow and careful" mode that checks the
  lattice's numbers in the training stations.

### 3.3 Scale and budget (Proposed, to verify in the spike)

- Test specimens: about 20k to 60k active voxels at once.
- Big structures are scale models on a test bed in the facility, not full
  size (decided 2026-12-02). Same voxel solver, bird's-eye camera.
- Everything that spawns (debris, particles, dust) has a hard cap.
- Phase 0 is a spike to measure this before anything else is built
  (section 10).

### 3.5 Contents, corrosion and pouring (no liquids)

No liquid simulation (decided 2026-12-02). What matters is what happens to
a container and its contents:

- A container's contents are rules, not fluid: what it holds, what that
  attacks (acid on steel, salt water on iron), how fast.
- Corrosion eats the shell voxel by voxel at a rate per material pair, so
  resistance shows as a shell that lasts. Pieces that break off can
  contaminate the contents (a flag and a colour change).
- When the shell is breached, contents pour out as a stream of small voxel
  cubes or granules that bounce and settle, reusing DART's barrel stream
  effect. Splashes and mixing use the same cubes.
- A build-your-own composites workshop may come after the rest runs. Any
  liquid there (resin) is a visual only.

### 3.4 Honesty about numbers

- A **calibration test** per material: every bench material's tensile,
  press, impact and hardness readings land within 2 to 5% of its table
  values, and the rankings a student can find (stiffness, ductility,
  hardness, toughness) are the real ones (`tests/sim/curves.test.ts`, since
  2026-12-14; see 3.6). These run headless in Vitest.
- The lattice under the curves is checked on its own: a lattice pull
  (`latticePullTest`) reads steel's stiffness within 25%, ranks steel,
  copper, aluminium and ABS, snaps glass near its strength and yields
  steel (`tests/sim/tests.test.ts`). The GPU solver is checked against the
  CPU one in the browser with `await lab.parity()` (no GPU in Vitest).
- A lattice over `maxVoxels` (data/tuning.json, 40,000) is refused.
- Displayed numbers round to 2 significant figures.

### 3.6 Curves for the numbers, voxels for the show (decided 2026-12-14)

A probe of all 29 bench materials on 2026-12-14 showed the lattice could
not give the right numbers for every material at once: brittle materials
read 1.5 to 2.7 times too stiff (concrete as stiff as aluminium), metal
strengths 20 to 30% high, elongation mostly ignored (titanium as ductile
as copper), impact energies following strength not toughness, and the
hardness column was the lattice's own measurement written back.

So the tensile, press, impact and hardness benches now read each
material's **curve** (`src/sim/curves.ts`), built from its table values:

- tensile: elastic, work hardening to the UTS, a neck, a break at the
  elongation; brittle materials a straight line to the UTS.
- press: brittle blocks crush at their compressive strength; the rest
  yield there and squash on.
- impact: load against travel whose area is the table's Charpy energy
  (new `impact` column, J, 10 mm notched bar).
- hardness: pressure levelling off at the table's Vickers number
  (handbook values now, not lattice ones).

The lattice still runs and is drawn. Its own break strains are raised
(`breakScale` in `data/curves.json`) so it never breaks by itself, and it is
cut where the curve breaks (`src/sim/cut.ts`): at the neck or a seeded row
(tensile), through the notch (impact), into rubble (brittle press). Curve
shapes and rig timing live in `data/curves.json`. Each rig runs to its
break in the same simulated time, whatever the material.

Not changed: the lay-up bench (fibre direction is the point, so it still
reads the lattice), drop tower, projectile and test bed.

### 3.7 Bending bench (HL structures, added 2026-12-14)

A beam on two supports 160 mm apart, pushed down at mid-span, built the same
way as 3.6: the numbers are beam theory on the table's values, the lattice
shows the bend and is cut at mid-span where a brittle beam snaps
(`src/sim/bend.ts`, `data/beams.json`).

- Sections: square bar, plank laid flat, plank on edge, I-beam, hollow box.
  Every section is 16 voxels (5 mm each), so the same amount of material:
  only the shape changes. I, the furthest fibre and the plastic modulus are
  worked out from the voxel rows, so a new section is data only.
- Stiffness 48 E I / L^3. A brittle beam snaps when M c / I reaches its
  tensile strength. A ductile beam yields at M c / I = yield and levels off
  at the plastic collapse load (yield times the plastic modulus); it is
  pushed to 1/8 of the span and does not break.
- Working load select: the safety factor is the highest load over it.
- Measures: stiffness (N/mm), highest load (N), safety factor.

### 3.8 Mechanisms bench (HL mechanical systems, added 2026-12-14)

A crate is lifted by a machine the student picks; nothing breaks yet. Rules,
not lattice mechanics, like the smart bench: the crate is voxels moved by
the rule and the machine is drawn around it (`src/sim/mechanisms.ts`,
`src/specimen/mechanisms.ts`, `data/mechanisms.json`).

- Setups: levers of class 1, 2 and 3; a pulley and pulley blocks of 2 and 4
  ropes; gear winches (simple, with an idler, compound); a belt winch; cams
  (eccentric, pear, heart, snail). A new setup is data only.
- VR from the sizes (arms, ropes, crank over drum times teeth or pulley
  ratios). Efficiency from per-part losses in data (pivot, pulley wheel,
  gear mesh, belt). MA = VR x efficiency; effort = load / MA. An idler
  flips the drum's direction and leaves the VR alone.
- Graph: effort moved against load raised (the slope is 1 / VR); cams: cam
  angle against follower rise.
- Measures: MA, VR, efficiency; for cams, the follower's highest rise.
- Not yet: friction that changes with load, a lever or gear made of a
  bench material that bends or snaps when overloaded, linkages.

### 3.9 Bridge scene: the first "thing in action" (started 2026-12-15)

A scale-model bridge (48 cm span, 5 mm voxels) across a gap between two
banks, and a cart carrying the chosen load rolled from bank to bank. This
is the first rig where the numbers are **not** from a curve: the voxels'
own bonds bend, yield and break, so where a bridge fails depends on its
shape as well as its material (`src/sim/bridge.ts`, `src/specimen/bridge.ts`,
`data/bridges.json`). It follows 3.3: big structures are scale models.

- Designs, built by rule from data: flat deck, deck with side walls,
  Warren truss, tied arch. A new design of an existing type is data only.
- The banks hold every voxel within 4 of either end (clamped ends). The
  cart's weight is a dead load on the deck voxels under its wheels, carried
  by raising their gravity scale; the solver step is unchanged. The cart
  rides on those voxels; sunk past 10% of the span, the bridge has failed
  and the pieces that come loose fall as debris.
- Readouts: bridge mass, load per gram of bridge (the measure model-bridge
  contests use), sag now and at worst, how the run went. Graph: sag under
  the cart along the span. Measures: deepest sag, mass, load carried across.
- Timing: with mass scaling a long, slender deck is slow (its slowest bend
  takes about 14,000 steps to swing), so this rig runs with lower global
  damping (0.0008, `data/bridges.json`) and the cart crosses in about
  26,000 steps: about 8 s on WebGPU at 120 steps a frame (seen in the
  browser pane).
- Honesty: the lattice is not calibrated for bending. An oak deck sags
  about 1.8 times beam theory under a still load (a 2-voxel deck is
  coarse, and the lattice reads E about 20% low), and a glass deck broke
  between 100 and 500 kg where theory says 170 kg. Shapes and materials
  rank correctly, which is what the scene is for: say "about" in any lesson
  that quotes its numbers.
- Seen in the browser: oak deck, 500 kg: cracks at the bank and drops the
  cart; oak Warren truss, 500 kg: across with 12 mm sag; glass tied arch,
  200 kg: across with 0.13 mm sag.
- Builder (added 2026-12-15): "Build your own" on the bridge panel opens
  the side of the bridge as a grid of joints, 8 voxels (4 cm) apart, 4
  rows from the deck up. Pick two joints to add a member (2 voxels thick)
  or take it away; both sides get the same frame and the deck is always
  there. The frames may use 2,400 voxels at most (the Warren truss uses
  2,272), so a student has to choose where material goes. The design is
  saved in the browser (localStorage) as "My design" and runs like the
  others. Touch, mouse and keys (arrows, Enter or Space, Escape). Rules in
  `src/sim/bridge.ts`, UI in `src/bench/builder.ts`.
- Rising load (added 2026-12-15): "Rising until it breaks" in the Load
  select parks the cart at mid-span. The load starts at the bridge's own
  weight and doubles every 8,000 steps, so weak and strong bridges both
  take a sensible time (about 13 s at 60 frames a second for an oak deck).
  It waits while the bridge is giving way, because a cracked bridge falls
  slowly here and the load must not climb on the way down. The graph is
  load against sag; the run reports the load that broke it and that load
  per gram of bridge. "Broke" is the same rule as a crossing: the cart has
  sunk a tenth of the span. The rise stops at 50 t. Numbers in
  `data/bridges.json` `rising`.
- Next, to be decided with Paul: members below the deck, the other things
  in action (vehicle shell, furniture), stations and jobs.

### 3.10 Helmet scene (started 2026-12-16)

A helmet with a head in it, dropped crown down on a flat steel anvil, as
helmet standards test them. The number that matters is the worst
deceleration of the head, in g. Like the bridge, no curve: the voxels' own
bonds crush, bend and crack (`src/sim/helmet.ts`, `src/specimen/helmet.ts`,
`data/helmet.json`).

- Choices: shell (any bench material, 5 mm), liner (none, helmet foam,
  polystyrene packaging foam, rubber, modelling clay, oak), liner thickness
  (10 to 35 mm), drop height (0.5 to 3 m). "Cut in half" shows the inside.
- The head is a rigid 5 kg ball pushed in slowly while the rig counts
  energy, as on the drop tower; push over weight is the g. The head gives a
  little itself (3 MN/m), which sets the bare-head figure and caps every
  helmet. Foam packed to 70% flat is solid: the head stops on the anvil
  with whatever energy is left.
- Limit shown: 250 g, the EN 1078 bicycle helmet figure; 1.5 m lands at
  5.4 m/s, that standard's flat-anvil speed.
- New material "helmet foam" (polystyrene at 60 kg/m3, crushes at 0.6 MPa),
  on this bench only. Foams get their own bond rules here (steady crush,
  no bulge), set on pressed blocks.
- Solver: a bond between two materials used to yield and break at the lower
  of their strains, so a stiff shell peeled off foam at almost no load. Now
  the lower stress decides, on every rig (2026-12-16; it was a switch,
  `StepParams.jointStress`, for the helmet's first day).
- Moving the test bed over: the old rule had let steel's yield strain set
  how much sand and clay could carry (63 and 12 kPa, not 229 and 61 under a
  moving footing). The bed now says "held" only when the ground carries the
  building with the footing at rest (`testbedRest` in `data/tuning.json`),
  since part of the moving push is damping. Sand holds 50 kPa and
  sinks at 150; soft clay (its own material, 25 kPa, this bench only) sinks
  at 50; slab and raft hold 400 and fail at 4,000 (a new choice on the
  panel); bedrock holds all. Cross-ply lay-ups carry about half of the two
  directions added up, as they should: glass 359 MPa, carbon 569.
- Honesty: the foam has no strain-rate effect, the shell is one voxel
  thick, and the 3 MN/m head is a round figure. Use it to rank helmets, not
  to quote g figures. It is not a safety tool.
- Next, to be decided with Paul: a kerb-shaped anvil (it would crack
  shells), a second drop on the same helmet, stations and jobs.

### 3.11 Vehicle shell scene (started 2026-12-16)

A full-size car driven nose first into a solid wall. The driver needs two
things at once: a gentle enough stop, and a cabin still long enough to sit
in. No curve: the voxels' own bonds bend, crush and crack
(`src/sim/vehicle.ts`, `src/specimen/vehicle.ts`, `data/vehicle.json`).

- Choices: body material (any bench material), sheet thickness of the
  crumple zone (0.5 to 4 mm) and of the cabin (1 to 5 mm), speed (30 to
  100 km/h). "Cut in half" shows the inside.
- The car stands on its nose on the solver's floor, which is the wall; the
  view lays it on its wheels. The tail is pushed in slowly while the rig
  counts energy, as for the helmet. The load is read at the wall: pushing
  the tail also has to overcome the solver's damping, which at first was
  more than half of the reading.
- Sheet is far thinner than a 5 cm voxel, so wall voxels stand for sheet of
  the chosen thickness (`sheetOf`, made-up materials with ids 60 to 62).
  `fold` is calibrated, not derived: a car with a 1 mm steel nose stops
  from 50 km/h in about half a metre at about 30 g.
- Limits shown: 40 g and 15% of the cabin's length. Round design figures,
  not a standard.
- At 50 km/h, nose / cabin: steel 1 / 3 mm 31 g, survives; steel 4 / 5 mm
  79 g, too stiff; steel 4 / 1 mm 25 g but 42% of the cabin gone;
  aluminium 1 / 3 mm 39 g at a third of the body mass; titanium 1 / 3 mm
  111 g; glass shatters. At 64 km/h steel 1 / 3 mm just fails (43 g) and
  1 / 5 mm survives (35 g).
- Honesty: folded sheet does not press on itself, there is no strain-rate
  effect, and the driver is taken to slow down exactly with the cabin (no
  belt stretch or airbag). Use it to rank designs, not to quote figures.
- Next, to be decided with Paul: a side impact, two cars meeting, a
  material of its own for the nose, stations and jobs.

### 3.12 Furniture scene (started 2026-12-16)

A chair that has to survive its sitter: sitting still, leaning back 20
degrees, or rocking 12 degrees to each side. No curve: the voxels' own
bonds bend, yield and break (`src/sim/furniture.ts`,
`src/specimen/furniture.ts`, `data/furniture.json`).

- Choices: material, design (stool, chair, chair with rails, solid sides,
  two front legs only), leg thickness (40, 60, 80 mm), joints (glued end to
  end, dowels, mortise and tenon, one piece), the sitter (75 kg to 5 tonnes,
  or rising until it breaks) and what the sitter does.
- Joints are the lesson. Where two parts meet there is one layer of voxels
  as stiff as the material, with a share of its tensile strength (3%, 10%,
  30%) and no stretch. The shares put the joints in the right order; they
  are round figures, not measured.
- The sitter is a dead load on the seat, with 15% on the back when leaning.
  Leaning turns gravity. The feet are held by stops, so a chair cannot slide
  or tip over. Collapsed means the seat moved 7% of its height (28 mm).
- The crash dummy grows with the cube root of the load.
- Checked by hand: four one-piece oak legs under 600 kg leaning 20 degrees
  should sway 1.0 mm by bending alone; the chair moves about 2.5 mm, the
  seat and joints included.
- Oak, 40 mm legs, leaning back, steady load: glued holds 200 kg and breaks
  at 250; dowels 650 and 700; dowels with rails 850 and 920; mortise and
  tenon breaks at 2,400.
- **The rising load reads high**, because a chair takes time to give way:
  dowels 770 (about 10 to 20% over), rails 980, glued 370 (about 50% or
  more over), mortise and tenon 3,340 (at least 40% over). The order is
  right. A steady load is the fairer test.
- Honesty: wood is the same in every direction here (no grain), there is no
  wear from years of use, and legs are thicker than a real chair's. Use it
  to rank designs, not to quote figures.
- Next, to be decided with Paul: tipping over, repeated sitting until a
  joint works loose, a chair builder, a table or shelf, stations and jobs.

---

## 4. Curriculum coverage

Each property gets at least one station or open-lab test.

| Property (A3.1 / B3.1) | Where the player meets it |
|---|---|
| Density | weigh station; same-size blocks on a scale |
| Tensile strength, yield, stiffness, ductility, elasticity, plasticity | tensile tester with live stress-strain graph |
| Compressive strength | hydraulic press; columns in scale-model buildings |
| Toughness, brittleness | Charpy pendulum; drop tower; cold Charpy (steel goes brittle) |
| Hardness | Brinell, Vickers, Rockwell indenters; scratch test |
| Malleability | press-forming and hammering a sheet |
| Fatigue | cyclic loading rig, counts cycles to failure |
| Creep | **Open**: long-time loading in fast-forward |
| Thermal conductivity | hot plate, thermal camera view |
| Thermal expansion | heated bar against a gap gauge; bimetal strip |
| Melting point | furnace |
| Electrical conductivity, resistivity | multimeter probe across a sample |
| Corrosion resistance | salt-spray cabinet in fast-forward |
| Flammability | burn test hood (cartoon flames, no harm content) |
| Hygroscopy | humidity chamber; timber swells |
| Food safety, toxicity, biodegradability, recyclability | data panel and client jobs; not simulated |
| Smart: piezo, shape memory, photochromic, MR fluid, ER fluid, thermoelectric | smart materials bench, one rig each |
| Composites | lay-up bench: fibre direction changes the tensile result |
| Structures: frame, shell, solid | build-a-bridge or shelf from voxels, then load it |
| HL A3.2/B3.2: second moment of area, beam shape, safety factor | bending bench (3.7): same material, five sections, working load |
| HL A3.3/B3.3: levers, pulleys, gears, belts, cams; MA, VR, efficiency | mechanisms bench (3.8); linkages not yet |
| B3.1 selection factors (aesthetics, cost, availability, LCA) | client jobs, using data plus the player's own test results |

Materials (Proposed starting list, all values from the existing EasyFEA
table where present): mild steel, stainless steel, tool steel, cast iron,
aluminium, copper, brass, titanium, lead, glass, borosilicate, ceramic,
concrete, brick, granite, oak, pine, MDF, plywood, ABS, PP, HDPE, nylon,
acrylic, polycarbonate, rubber, foam, CFRP, GFRP, Nitinol, PZT, sand,
gravel, clay, water. The list is data; add more without code.

---

## 5. The map builder (Proposed)

Paul builds the facility; the tool exposes everything the game uses.

- Place, paint and erase voxels by material. Prefabs for equipment.
- **Equipment as placed kinds**: press, tensile tester, pendulum, furnace,
  drop tower, scale, crane. Each has an inspector (force limit, speed,
  temperature) and works in play mode at once.
- **Play in editor**: press a key, walk the room, run the machine. This is
  the "work in tandem" loop: Paul builds and tests, reports what feels
  wrong, the code side fixes the rule or the data.
- **Stations and scripts**: a station names its task, pass condition and
  dialogue ([Paul]). Stored as JSON next to the map.
- **Materials editor**: tweak a material's numbers and see the tensile
  curve update, so tuning does not need code.
- Files saved as JSON, committed to the repo.

---

## 6. Stack (decided 2026-12-02: A)

Reusing as much code as possible is the priority, DART's map builder
especially. Two options were considered, both keeping every file local:

- **A. Follow DART**: TypeScript, Vite, three.js from npm, Vitest,
  Cloudflare. Reuses DART's voxel and editor code nearly as is. Needs a
  build step. Rapier only if a test needs rigid bodies the lattice cannot do.
- **B. Follow edu**: plain ES modules served as is, three.js committed to
  the repo. Matches the rest of `edu/tools`, but DART's TypeScript has to be
  ported by hand.

Recommendation: **A**. The reuse is large, the code is TypeScript already,
and the result can be built into `dist/` and served as static files.

The lattice runs on WebGPU compute (decided: target is an M1 MacBook Air
in Chrome, WebGPU expected). The CPU solver is the fallback and the
reference the tests run against. Moving the CPU fallback into a worker is
still to do.

---

## 7. Architecture (draft)

```
src/
  sim/        lattice, bonds, heat field, smart rules   (pure, no DOM)
  materials/  table loader, calibration                  (pure)
  voxel/      volume, mesher, carve, islands             (from DART)
  equipment/  press, tester, pendulum ... logic          (pure)
  render/     three.js scene, meshes, graphs
  editor/     map builder                                (from DART)
  game/       stations, notebook, client jobs, dialogue
data/
  materials.json, equipment.json, tuning.json, maps/*.json
tests/
```

Simulation never imports the renderer. Seeded PRNG for anything random.
All tuning numbers in `data/`.

---

## 8. Content rules

From `~/Documents/CLAUDE.md` and the edu rules: ages 10 and up, no
trademarks (no real testing machine brands), no em dashes, nothing fetched
from another host, Paul writes story, names, characters and lesson wording.

---

## 9. Limitations text (to show in the UI)

Draft of what the lab admits about its own numbers: simplified model,
numbers right in size and order, not for real engineering decisions. Final
wording [Paul].

---

## 10. Phases (Proposed)

| Phase | Goal | Done when |
|---|---|---|
| P0 Spike (done, see 13) | Lattice solver on WebGPU with a CPU fallback; one steel bar pulled apart, one glass bar snapped, one clay block squashed | three behaviours visibly different at 60 fps with 30k voxels; tensile E within 25 % in a headless test |
| P1 Skeleton | DART voxel code and first-person controller ported, one room, walk to a bench and switch to its camera | preflight green; room loads in the browser |
| P2 Map builder v1 | DART editor ported: paint voxels, place equipment, doors with checklist conditions, play in editor | Paul builds a room and runs the press in it |
| P3 Core equipment | Tensile tester with graph, press, pendulum, hardness, scale | calibration tests pass for 10 materials |
| P4 Heat and electrics (done 2026-12-03, see docs/plan/P4.md) | Heat field, furnace, hot plate, multimeter | melting, expansion and conductivity stations work |
| P5 Scale models and chemistry (done 2026-12-03, see docs/plan/P5.md) | Scale-model test bed, foundations, granular soil, drop tower; containers, corrosion, pouring | a model block sinks in sand, cracks concrete, holds on bedrock; acid eats a steel can and the contents pour out |
| P6 Smart and composites (done 2026-12-03, see docs/plan/P6.md) | Smart bench, lay-up bench | one rig per smart behaviour |
| P7 Training and jobs (done 2026-12-03, see docs/plan/P7.md) | Intern checklist, locked doors, stations, notebook, client jobs, Paul's voice lines | full basic training playable |
| P8 More materials and data panel (done 2026-12-03, see docs/plan/P8.md) | 16 more materials from section 4's list; selection data (cost, embodied carbon, recyclable, biodegradable, food contact, toxicity) in a data panel; client jobs can ask for it | every new material passes the all-material calibration tests; a job passes or fails on data |
| P9 Buildings from CAD (started 2026-12-04, see docs/plan/P9.md) | A building modelled in Fusion and exported to a mesh file is placed in a room, solid from its own triangles; editor: add model, units, up axis; fit doors to its doorways; doors that slide open | Paul's building walks with doors, lights and benches placed on it |
| P10 Training editor panels (started 2026-12-04, see docs/plan/P10.md) | Checklist items, stations, client jobs, voice lines and the induction edited in the map builder, with references that follow renames; a Sequence view of the whole flow; play from any checklist item | Paul writes a training sequence in the editor and plays it from any item |
| P11 Turning voxels, flying pieces, hot plate melting, projectiles (proposed 2026-12-07, see docs/plan/P11.md) | Voxels drawn turned with the material; pieces cut free become solid chunks that fly and land; the hot plate gets a temperature setting and melts the bar; a projectile bench fires a ball at a clamped sheet | a glass bar's halves fly off the impact bench; copper melts on a hot enough plate; a fast steel ball goes through thin aluminium and a slow one dents it |

Each phase can be split into task cards for an Inkling swarm (see
`~/Documents/INKLING.md`): the lead keeps the solver core, the contracts and
any 3D maths; builders take equipment, UI, data and editor panels, each in
owned folders. P0 is lead work only.

---

## 11. Open questions

1. How the solver should handle loose pieces. Mass scaling (see 13) makes
   free pieces fall very slowly, so they probably need to become rigid
   debris, as DART's islands do. Needed by P5.
2. Specimen shapes: dog-bone bars so breaks happen in the gauge length, not
   at the grips. Needed by P3. Tried 2026-12-02 (`shoulder` option in
   `tensileTest`): with a 5-voxel bar the break moved from the grip edge
   to the shoulder edge, and pulling from both ends did not move it either.
   The stiff ends concentrate strain at this resolution. Next ideas: a
   finer bar, a gauge that narrows slightly toward its centre (allowed by
   real test standards), or a per-node strength scale in the lattice.
   Also ruled out: the start-up jolt. Easing the crosshead in
   (`rampSteps`) fixed the early part of the curve but left the peak and
   the break rows unchanged.
3. Drawing: fixed-size cubes show gaps when a bar stretches. A deformed
   surface mesh or stretched cubes. Needed by P3.
4. Brittle materials under pressure. Fixed 2026-12-02, with limits. A
   spring lattice split a brittle block sideways at about 1 / Poisson's
   ratio (4) times its tensile strength (glass crushed at 180 MPa, table
   1000; glass read softer than steel). Now each node stores its most
   compressed bond strain ("squeeze", a third vec4 of state), and a bond's
   tensile break strain grows by `squeeze` (2) times the two nodes' squeeze
   beyond that break strain, so a pulled bar is unchanged (glass still
   snaps at 50 MPa). Brittle crush strains are scaled by `crushFactor`
   (1.25) because bonds along the load strain more than the block does.
   Result: glass 730, concrete 38, cast iron 840, acrylic 141 (all within
   30%); glass about 380 HV (handbook about 550), harder than steel. Left:
   one crushFactor fits these four only to 30%; corner columns of a
   lattice still bulge more than the middle.

---

## 12. Decisions log

| Date | Decision |
|---|---|
| 2026-12-17 | Paul approved the graphics plan with a clean lab look, G1 to G3 first, then look together: `docs/plan/graphics.md` (light and shadow, finishes, machines on every bench, then surfaces, shapes, room, effects). |
| 2026-12-17 | Editor: a File menu like DART's, a blank start (floor, light, start; Paul) and imported models kept in the room: `docs/plan/editor-files.md`. |
| 2026-12-16 | Furniture scene (3.12): chairs fail at the joints, so joints are a thin layer of weaker material; leaning turns gravity; feet are held. The rising load doubles every 20,000 steps, not the 8,000 of the bridge, to read less high. |
| 2026-12-16 | Paul: "start the vehicle shell scene next". A car into a wall (3.11), not a ball fired at a panel: the crumple zone and the cabin pull in opposite directions, so there is a design to find, not just a strongest material. Bench `vehicle-1` on bench E beside the scales. |
| 2026-12-16 | Paul: "start the helmet scene next". Crown-down drop on an anvil with peak g on the head as the score (3.10), rather than a ball fired at a helmet: it is how helmets are tested, and it makes the lesson clear (too hard and too soft both fail). Bench `helmet-1` on bench K, between the drop tower and the projectile bench. |
| 2026-12-15 | Paul: "add a load that keeps rising until it breaks". Parked at mid-span, as a model bridge contest does it, so designs compare on one number (3.9). A weak spot elsewhere only shows in a crossing. |
| 2026-12-15 | Paul: "add the bridge builder next". Members between joints on the bridge's side, mirrored to both sides, with a voxel budget about a Warren truss's worth (3.9). Chosen over free voxel painting: it is how model bridges are made, it teaches triangulation, and it works with a finger. |
| 2026-12-16 | Paul: "Sink, use softer clay". Replaces "soft clay holds 50 kPa" in the row below. The test bed gets its own soft clay (25 kPa), so clay and sand give different results under the lightest building. The modelling clay is unchanged. |
| 2026-12-16 | Paul: yes to changing three test expectations that came from the old joint rule or the test bed's start-up jolt: soft clay holds 50 kPa, a slab holds 150, a cross-ply carries up to half of (along + across). One joint rule for every rig; the switch is gone. |
| 2026-12-15 | Paul: "start the bridge scene". First "thing in action" (3.9): a scale-model bridge whose own voxel bonds break (no curve), a cart as a dead load, four designs from data. Bench `bridge-1` on bench J beside the test bed, behind the mechanical checklist. |
| 2026-12-14 | Paul asked for the mechanisms bench next (3.8), and for two independent reviews on the V100s (inkling-2-mini through Pi). His direction: bench tests are not the endgame; seeing materials in action in things (bridges, helmets, vehicle shells, tools, furniture) is, with a playful destructive feel. Reviews in `docs/reviews/`. |
| 2026-12-14 | Paul asked for the HL structures bending bench; built on the curve approach (3.7). Sections share one area so shape is the only change. Bench `bend-1` sits beside the impact rig on bench C, behind the mechanical checklist. |
| 2026-12-14 | Paul: tensile, press, impact and hardness readings come from material curves, not the lattice; the lattice shows the motion and is cut where the curve breaks (3.6). |
| 2026-12-02 | Draft 0 written. Repo started at `edu/tools/materialslab`. |
| 2026-12-02 | Repo moved out of edu to its own folder, `~/Documents/GitHub/materials`; edu will only link to it. |
| 2026-12-02 | Repo named `materials`. Stack A (Vite, TypeScript, three.js) for maximum reuse, DART's map builder included. |
| 2026-12-02 | Target M1 MacBook Air in Chrome; WebGPU used, CPU fallback. |
| 2026-12-02 | First person throughout; bird's-eye camera for scale-model tests; some benches lock to a bench view. |
| 2026-12-02 | Big tests are scale models. No real liquids: contents are rules, pouring is voxel cubes or granules (DART barrel stream). Composites workshop possibly later. |
| 2026-12-02 | Notebook saved for the player only. Audience DP, approachable for grades 9 and 10. No student builds in v1. |
| 2026-12-02 | Paul writes and voices the facility. Intern checklist with locked doors: material properties, then chemical, then mechanical. |
| 2026-12-03 | P8 chosen by Paul: more materials and a data panel. The panel shows only what the lab does not simulate, never measured properties. Water, gravel and CFRP/GFRP rows left out (no liquids; sand covers gravel; the lay-up bench builds composites). |
| 2026-12-03 | P7: checklist order comes from bench locks (benches list the items they need) as well as doors, so the room did not need re-laying into wings. Stations check the player's own notebook runs, not table values. ?unlock=1 opens everything for testing. |
| 2026-12-03 | Hardness bench gets a scratch test: a rule (w = sqrt(8F/(pi H)) from the indenter's HV), not solver contact. Cut and loose voxels become capped sand-like dust. |
| 2026-12-02 | P0 spike done: spring lattice with plastic and breaking bonds, WebGPU and CPU, calibrated (section 13). |

---

## 13. P0 spike results (2026-12-02)

Code: `src/sim/` (solver, rigs), `src/spike/` (test page), `tests/sim/`.
Run with `npm run dev`; preflight is `.swarm/preflight.sh` (`npm run check`).

**Method.** One node per voxel, 18 springs each (faces and edges).
Each spring yields (its rest length creeps) and breaks (in tension or
compression). Explicit integration with mass scaling: every node gets
enough inertia to be stable at dt = 1 ms, so all materials share one time
step. Calibration factors in `data/tuning.json`: `kFactor` 0.5 (stiffness)
and `yieldFactor` 0.58 (a spring lattice yields about 1.75 times high
because the diagonal springs stay elastic). Brittle materials weaken springs
next to a crack so the crack runs. A compression-only pressure term keeps
plastic volume roughly constant, so squashed clay bulges.

**Measured (CPU tests, 5 x 5 x 24 bar):** steel E 200 GPa (target 200),
ranking steel > copper > aluminium > ABS correct, glass snaps at about 49 MPa
(target 50) and drops to zero, steel yields and hardens. Clay squashed 40%
stays squashed and widens from 10 to about 12.5 voxels (volume-preserving
would be 13.4).

**Measured (browser, WebGPU, this Mac):** 32,768-voxel clay press at about
9,300 steps per second, so about 70 fps at 128 steps per frame. 3,456-voxel
glass bar about 27,000 steps per second. CPU fallback: about 2,800 steps
per second on 750 voxels, so only small specimens. Not yet measured on an
M1 Air.

**Known weak spots.**
- Steel's peak is about 460 to 530 MPa (table 400) and it breaks at 25 to
  33% strain depending on speed; it breaks next to the grip (straight bar).
- Faster pulls read higher stresses (spring damping).
- Brittle cracks are a few voxels thick, not one clean plane.
- Mass scaling: static loads are right (gravity uses true mass), but loose
  pieces fall in slow motion. See open question 1.
- Fixed-size cubes leave gaps when a bar stretches a lot.

