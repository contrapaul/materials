# HANDOFF

Newest entry first.

## 2026-12-18: break it with style (graphics G7)

**Asked (Paul):** start graphics step 7. Plan: `docs/plan/graphics.md`.

**Built:**
- Sparks and dust puffs. A metal piece (metalness 0.5 or more) that breaks free throws a shower of short bright streaks that arc and bounce. Any other piece, and every batch of chips, raises a soft puff that grows, rises and fades. Pure pools in `src/debris/effects.ts` (written by Qwen from a brief), drawn by `src/debris/effects-view.ts` (one draw call each), hooked into `src/debris/index.ts`. Hard caps of 240 sparks and 40 puffs; numbers in `data/debris.json`.
- Hot things glow. On the heat rigs a voxel above 500 C lights itself a little with its own heat colour, up to full at 1300 C (`glow` in `data/render.json`, `glowAmount` in `src/specimen/maths.ts`, a per-voxel `aGlow` in `src/render/voxels.ts`). The thermal camera view does not glow.
- Contact shading and bloom on `high` only (`src/render/post.ts`, `src/render/post-passes.ts`): three's GTAOPass at half resolution, then a bloom on what is brighter than white (sparks, hot metal, the G6 light panels), then OutputPass. The passes are in their own file, loaded by a dynamic import only when wanted, so `low` and `medium` never fetch them. An "Effects" switch on the start screen (shown on `high` only, saved with the other settings) and `?effects=off` turn them off.
- Chips were already there (P11) and are unchanged.

**Decided:** the first contact shading left a bright halo band along bench edges where the wall or floor behind was far away; a small thickness (0.12 m) fixed it. The first glow made melted steel a white blob with no shape; glow strength went from 1.6 to 0.6 and bloom from 0.6 to 0.35, so it is "a little glow". Qwen wrote the pure sparks and puffs module and its 10 tests in a few minutes from a typed brief; it checked its work by stashing in the shared git stash (it left nothing behind), which a future brief should forbid.

**Checked:** `tests/debris/effects.test.ts` (caps hold, newest kept, deterministic, sparks start upward and bounce, puffs grow and fade), `tests/render/post.test.ts` (effects on `high` only; the URL and the switch turn them off; no file but post-passes.ts touches the passes, and only by a dynamic import), a glow test in `tests/specimen/maths.test.ts`, and the settings tests. Browser: on `high` the passes load and the shading darkens contacts (press base, figure, bench feet) with no halo; `?effects=off`, `low` and `medium` fetch none of it and show no switch; mild steel at 1100 C reads lit, not blown out; sparks and puffs drawn at the impact bench. No console errors. `npm run check`: 777 tests passed.

**Not done:** sparks and puffs were checked by spawning them in the page, not from a real break: the browser pane was hidden, so the impact run was too slow to reach a break while watched. Frame cost on `high` with the effects (and on a phone) is not measured. The editor view does not use the effects. A spark does not light the room around it.

## 2026-12-18: a room with a story (graphics G6)

**Asked (Paul):** start graphics step 6. Plan: `docs/plan/graphics.md`.

**Built:**
- 38 dressing prims in `data/rooms/training.json` (ids start `dress-`), all decor: a steel housing and glowing panel at each of the three ceiling lights; a green pipe and a grey pipe along the north wall and a red fire main and cable tray along the west wall, with brackets; three wall shelves and one high steel shelf with tubs and offcuts; yellow walkway lines along the main aisle to the door; a hatched hazard area in front of the furnace bench, a stripe in front of the yellow block, and stripes on the door frame; four blank sign boards (safety green and blue). Sign wording is Paul's: the boards are blank until then.
- Two new surfaces (`data/surfaces.json`, `src/render/painters-lab.ts`): `light-panel`, which lights itself through a new `glow` value (`src/render/surfaces.ts`), and `hazard-stripe`, yellow and black bands that paint their own colour.
- The three ceiling spots moved from 3.35 m to 3.22 m, just under the new panels, so the housings do not shadow the room.

**Decided:** Qwen drafted the layout from a brief in 4 minutes. Claude fixed it before placing it: the walkway was 0.3 m wide and now follows the real aisle to the door; brackets, signs and stripes that floated off the wall now touch it; shelves were raised to 2.0 m; the four furnace bars became one hatched area; the white sign became green (it vanished on the white wall). The plan said room data only: the glow and the stripes needed the two small surface additions above.

**Checked:** `tests/level/dressing.test.ts`: dressing is decor, inside the room, anything below 2 m is against a wall and clear of every bench and the door (0.6 m), and each ceiling spot has a lit panel. Surface tests cover the glow and the stripe colours, and the new surfaces tile. Browser, before and after from the door and at a bench: fittings, pipes, shelves, signs and floor lines show; lighting at the bench is unchanged; no console errors. `npm run check`: 763 tests passed.

**Not done:** draw calls in the room went from about 107 to 132 a frame on this Mac (about 23% more). Frame time could not be measured in the hidden browser pane, and phone frame time is not measured, so the plan's "within 10%" is unverified. If it is too costly, the dressing could be merged into one mesh per surface, or kept out of the shadow maps. The editor's other rooms were not dressed.

## 2026-12-18: machines with shape (graphics G5)

**Asked (Paul):** start graphics step 5. Inkling is offline; Qwen on dgx-spark is the model being tried. Plan: `docs/plan/graphics.md`.

**Built:**
- Shared machine parts and paints: `src/specimen/parts.ts`, `data/machines.json`. One shared material per paint (a muted blue body, bare steel frame, dark, rubber, bolt, screen); rounded boxes; rubber feet under bases tall enough to show them, keeping the base's outer size; bolts; a control box with a screen.
- Every machine builder uses them (`src/specimen/machines.ts`, `tensile.ts`, `launcher.ts`, `helmet.ts`, `mechanisms.ts`, `smart.ts`). The six copies of the old grey and dark materials are gone. Bases, beams, crossheads and housings are body blue; columns and rails bare steel. The press beam and tensile crosshead have bolts; the press, tensile, impact and hardness machines have a control box. Materials with a meaning (water, glass, glow, the needle, the extensometer) are unchanged.

**Decided:** Qwen was briefed to build it but stopped at its hour limit with only the paints file and a recording script done. Claude built the rest and kept Qwen's paint choices; Qwen judged the before and after pictures. Following its advice, the press columns are body blue too, so the frame reads as one piece. A machine may grow up to 5% (bolts, control boxes) and never shrink, so nothing a specimen stands on moves.

**Checked:** `tests/specimen/shapes.test.ts` holds every machine's size from before G5 (`shapes-baseline.json`) and checks it, plus the parts. `tests/render/finish.test.ts` now counts unindexed parts and leaves glowing parts out of the solid mesh. Browser, before and after from the same spots (press, tensile, hardness): each machine stands out from its top. No console errors. `npm run check`: 755 tests passed. Qwen on the pictures: all three better; it wrongly saw feet on the hardness tester (its base is too thin for them).

**Not done:** bolts, feet and control boxes are too small to see from walking distance, because the machines are small on the benches; making them bigger is a separate change. The room draws about 138,000 triangles, up from 94,000 (rounded edges); phone frame time not measured. The blue body is close in hue to the wall stripe. Bridge and furniture scenes are not machines and were left alone.

## 2026-12-17: surfaces with depth (graphics G4)

**Asked (Paul):** start graphics step 4. Plan: `docs/plan/graphics.md`.

**Built (Qwen on dgx-spark, in its own worktree; read, tuned and checked by Claude):**
- Each surface painter draws three maps from one pass: colour, height and roughness (`drawSurfaceMaps` in `src/render/surfaces.ts`, `src/render/painters-lab.ts`). The materials use them as `bumpMap` and `roughnessMap`; how strong the bump is per surface is `bump` in `data/surfaces.json`.
- Relief: trowel arcs and grit on concrete, recessed grout on tile, roller stipple on paint, streaks on steel, grooves and grain on wood, raised studs on the rubber mat. The light painted into the mat studs and tile edges is gone; the bump does it now.
- Every surface keeps its real size (`metres: true`), floor and walls included (`src/level/build.ts`). Steel grain is the same size on a leg and a shelf.
- The training room floor is sealed concrete and its walls painted wall.

**Decided:** concrete and wall paint are drawn near white, so the floor and walls keep their own colour and only gain relief (the first try made the room grey and dirty, not a clean lab). Each surface is painted once and its three maps cached.

**Checked:** new tests in `tests/render/surfaces.test.ts` (maps tile, mat colour has no painted light, all surfaces in metres, steel grain size on leg and shelf). Browser, before and after from the same spot: room colour unchanged, studs lit by the lamp, wood board grooves, wall and floor relief faint. No console errors. `npm run check`: 722 tests passed.

**Not done:** no model review: both Inkling servers refused connections. Walking past a wall for shimmer was not seen (the pane cannot grab the mouse); mipmaps are on and nothing in a map is under 2 px. Frame time not measured. The floor relief is faint under the soft fill; `bump` can go up if Paul wants it rougher.

## 2026-12-17: editor File menu, blank start, models kept with the room

**Asked (Paul):** the editor lacks things DART's builder has: no File menu, model import hidden, and every session starts with a full room instead of a canvas. A new room: floor, light, start. Plan: `docs/plan/editor-files.md`.

**Built:**
- **E1 Blank start:** `newFacility` is a floor, one shadow spot and the player start. The editor opens the room saved last, or a new one (`src/editor/files/open.ts`); the training room opens only from Open, as a copy, so visiting no longer copies it. `hasCeiling` (`src/level/validate.ts`): a room with no ceiling is seen from outside on opening, and benches may stand above its floor.
- **E2 File menu:** New, Open, Export, Import, Import model, as in DART (`src/editor/files/index.ts`). Model import is one function (`src/editor/files/model.ts`), also behind the outliner's "+ Add model".
- **E3 Models kept:** an imported model's bytes are kept beside the room in IndexedDB (`StoredRoom.models`) and inside an exported file as `modelData`, read back by Import (`src/model/embed.ts`, `src/editor/files/file.ts`). The editor and the game load them before drawing. Limit 25 MB a file (`data/editor.json`).

**Decided:** model bytes are not in the room itself: the editor keeps a full copy of the room per undo step (up to 200).

**Checked:** tests `tests/editor/files/open.test.ts`, `tests/model/embed.test.ts`. Browser, on an empty browser store: first visit makes one blank room, a second visit reopens it; Open from a built-in copies it; File menu New and Open; Import model (file handed in from the console) kept through a reload and in Play, drawn in the game. No console errors. `npm run check` green.

**Not done:** Export and Import were not clicked (unchanged code, now in the menu; the model round trip is tested headless). The file picker itself was not used. A new room has no walls, so in Play the player can walk off the floor. Saved rooms and the training room are all named "[Paul]" on the Rooms screen, so they are hard to tell apart. Models already placed from `public/models/` are not copied into the room.

## 2026-12-17: Escape and E leave a bench

**Asked (Paul):** Escape or E at a bench should go back, not pause.

**Built:** `backKey` in `src/bench/camera.ts` (Escape, or the use key unless a menu or text field has focus). The bench calls the game's `leaveBench` (`src/game/main.ts`). E takes the mouse again at once. Escape cannot (browsers refuse a mouse grab from Escape), so the room shows with its hint line and no pause screen until the next click (`ui.waitForClick`).

**Checked:** a test for `backKey`. Browser: E at the press bench leaves and asks for the mouse once; Escape leaves with no pause screen; E with a bench menu focused stays at the bench. `npm run check`: 703 tests passed. The real mouse grab could not be tried: the browser pane refuses it.

**Not done:** not tried with a gamepad (its use button goes through the same `leaveBench`).

## 2026-12-17: light, reflections and machines on every bench (graphics G1 to G3)

**Asked (Paul):** make the graphics less flat and more realistic. Plan first (`docs/plan/graphics.md`), then "Start, clean lab": steps G1 to G3, then stop and look together.

**Built, on `feat/graphics`:**
- **Light and shadow:** three ceiling spots that cast shadows (room file), a lamp over the bench in use, and far less fill. Rigs, specimens and broken pieces cast and receive. `src/render/scene.ts` now lights the game and the editor alike; `src/render/spot.ts` makes every spot. Lights have `angle` and `penumbra`, also in the editor.
- **Finishes:** `finish` (roughness, metalness, opacity) for all 38 materials in `data/materials.json`, drawn per voxel in one mesh (`src/render/voxels.ts`). Clear materials are see-through. `src/render/environment.ts` draws the grey room that shiny things reflect. Stress and temperature colours use a plain matt finish, so they read as before.
- **Still machines:** each bench shows its rig with the default settings, frozen into one mesh with only its outside faces (`src/specimen/still.ts`), and hidden while the live one is in use. All 21 come to about 92,000 triangles.
- Shadow maps are redrawn only while a bench is in use, a door moves or the voxel layer changes.
- Presets: `low` no shadows, `medium` the bench lamp's only, `high` all. Touch devices now start on `medium` (`touchDefault` in `data/render.json`).

**Decided:**
- The reflected room is dark with bright panels. A pale one washed the shadows out.
- No metal has metalness over 0.8: a full metal shows only reflections and went nearly black.
- See-through specimens cast no shadow; a solid one under glass looked wrong.
- Each voxel's brightness differs by up to 4%, so the cubes can be seen (not in the plan).

**Checked:**
- `npm run check`: 76 files, 702 tests passed, no em dashes, no remote fetches. New: `tests/render/finish.test.ts`.
- Browser, WebGPU, `high`: the room, car before and after a crash, press with five materials, tensile, bridge, helmet, hot plate, furnace, test bed, bending with Show stress, projectile through glass, smart, mechanism, chair. Leaving a bench brings its still rig back. `low`, `medium` and the editor also viewed. No console errors. Every bench kind except hardness, impact, scale, expansion, multimeter and lay-up has been opened.
- Draw time on this Mac at 2560x1600, car bench / room: `low` 4.2 / 3.9 ms, `medium` 4.0 / 4.7 ms, `high` 4.8 / 5.5 ms (car bench before: 3.0 ms). Noisy figures. 15 rebuilds of a rig: no growth in geometries, textures or programs.
- Qwen judged before and after pictures: clearly better. Its fair points are under "Not done".
- Inkling's finish values are not a second opinion: it read the file after my values were in it. The finishes are my judgement, by eye.
- Inkling reviewed the code from the diff. One real fault, now fixed with a test: a still glass block (drop tower) was drawn solid. Wrong claims: rigs frozen before being painted, and shadows checked before the benches update.

**Not done:** not measured on a phone or a school laptop, nor with 40,000 voxels. Machines still look small on the big benches. The ceiling lights have no visible fittings yet (G6), so the pale patch on the ceiling looks like a stain. The helmet hangs with no visible hook. The dots on the green mat stand out more than before. A specimen that mixes clear and solid materials (polycarbonate shell with a foam liner) casts no shadow at all. G4 to G7 wait for Paul.

## 2026-12-16: wood tops under the dark machines

**Asked (Paul):** change the black bench tops under the dark machines to wood.

**Built:** `data/rooms/training.json` only: benches B (press, chair), C (impact, bend), E (scale, vehicle), G (expansion), H (hot plate) and I (multimeter, mechanisms) now use the `wood-top` surface and colour of bench J. Benches A, D, F, L, M and N stay black laminate.

**Checked:** all ten rigs opened in the browser: the dark bases now stand out, and the oak chair and the clay block are still easy to see. No console errors. `npm run check`: 75 files, 694 tests passed.

**Not done:** the copper bar on the multimeter is close to the colour of the wood, though still visible. On benches G and H the boards run across the bench, not along it. The editor's bench tool still places a laminate top. The tensile frame and the furnace are dark too and still stand on black.

## 2026-12-16: press frame, and a look at the other benches

**Asked (Paul):** check the benches not yet seen under the new lighting, then fix the press.

**Found:** specimens read well on all 11 benches, in the building test room and with the editor's `sun` field. The press frame had been wrong since it was first drawn (2026-12-02): centred on a corner of the block, narrower than it, and with posts 0.02 voxels thick. The block also sat half a voxel into the bench.

**Built:** `createPressMachine` now draws a base, two columns, a beam, and a platen on a ram, centred on the block. The platen rests on the block's top and follows it down. Proportions are in `data/rigs.json` "press", as shares of the block's width, so all three sizes look alike. Drawing only: the solver and the readings are untouched.

**Checked:** a new test (fails on the old frame) for centring, clearance, post thickness and contact. Browser, WebGPU: clay at rest and at 37% squash, crushed granite, and the 32 cubed block at rest. No console errors. Glass broken on the drop tower and by the projectile on the mat bench.

**Not done:** dark machine parts still blend into the black laminate on the scale, impact, bend, expansion, hot plate and multimeter benches. The editor's 3D view ignores `lighting.sun`; only Play shows it. Large pieces landing on the mat have not been seen in the browser.

## 2026-12-16: furniture scene

**Asked (Paul):** "start the furniture scene next".

**Built (PLAN 3.12), in the worktree `materials-furniture`, branch `feat/furniture`:**
- `src/sim/furniture.ts`, `data/furniture.json`: five chair designs, four kinds of joint, the sitter, the rising load. Bench kind `furniture`, `furniture-1` at [3.8, 0.92, -3.8], beside the press.
- `src/specimen/furniture.ts`: floor plate and crash dummy. It grows with the load and goes over backwards when the chair collapses.
- Panel: Design, Leg thickness, Joints, Sitter, Sitter does. Notebook measures `moved`, `mass`, `breakLoad`, `loadPerKg`.
- The solvers are unchanged. New parity case "chair".
- Tests: `tests/sim/furniture.test.ts` (6, about 160 s: each runs the solver).

**Decided:**
- 2 cm voxels and legs of at least 40 mm: finer, thinner legs took the solver too long to settle.
- A chair has held only once its seat has stopped moving. A fixed wait had passed a glued chair that was still falling.
- The parity check never calls `read()`, which puts the sitter on. The new case first compared an empty chair (11 N at most, so 5 N of rounding looked like a 39% gap). It now starts with the sitter seated.

**Checked:**
- `npm run check` on top of 6449e17: 75 files, 693 tests passed, no em dashes, no remote fetches.
- `await lab.parity()`: all five cases `ok: true`.
- Browser, WebGPU, phone size and 1280x800: panel, view, graph, collapse; oak, glass and rubber. Breaking load within 1% of the CPU solver. No console errors.

**Not verified:**
- A run at normal speed (the pane is throttled, so frames were driven by hand). At one batch a frame, 60 frames a second should give about 12 s for the default chair with a rising load.
- Phone, school laptop, and the CPU fallback (about a minute a run or more).
- The rising load reads 10 to 50% or more above the steady load that breaks the same chair (PLAN 3.12).
- Panel wording is a placeholder for Paul.

## 2026-12-16: vehicle shell scene

**Asked (Paul):** "start the vehicle shell scene next".

**Built (PLAN 3.11), in the worktree `materials-vehicle`, branch `feat/vehicle-shell`:**
- `src/sim/vehicle.ts`, `data/vehicle.json`: the car (nose, cabin with window openings, engine), sheet materials, the crash. Bench kind `vehicle`, `vehicle-1` at [4.95, 0.92, 3.8], behind the mechanical group.
- `src/specimen/vehicle.ts`: wall, floor plate, wheels, crash dummy, the drive up. "Cut in half" works here too.
- `src/sim/materials.ts`: `SHEET_IDS` (60 to 62) and `setSheetMaterial`. They are replaced each time a car is built, so only one car can be drawn at a time.
- Panel: Body, Crumple zone, Cabin, Speed. Readouts: peak, the 40 g limit, cabin length lost, stopping distance, verdict. Notebook measures `peak`, `cabinLost`, `stopping`, `mass`.
- The solvers are unchanged. New parity case "small car".
- Tests: `tests/sim/vehicle.test.ts` (11), on a car of 10 cm voxels.

**Decided:**
- Read the load at the wall, not at the tail: more than half of the first reading was the solver's damping. Half the push speed now changes the peak by under 15% (a test holds that; 8% at full size).
- Bulkhead that breaks off counts as cabin lost (a shattered glass car had read 7%).

**Checked:**
- `npm run check` on top of e013ea4: 74 files, 687 tests passed, no em dashes, no remote fetches.
- `await lab.parity()`: all four cases `ok: true`.
- Browser, WebGPU, phone size and 1280x800: panel, view, graph, verdicts; steel, aluminium, titanium and glass; 50 and 100 km/h. Same figures as the CPU solver. No console errors.

**Not verified:**
- A run at normal speed: the pane was throttled to 2 frames a second, so frames were driven by hand. At one batch a frame, 60 frames a second should give about 4 s for the default car and 15 s for one that shatters.
- Phone, school laptop, and the CPU fallback (about 1.5 minutes or more a run).
- Panel wording is a placeholder for Paul.

## 2026-12-16: bench lighting

**Asked (Paul):** fix the bench lighting, which washed out pale materials.

**Found:** two faults, neither of them the room's lamps being too bright.
- Specimen voxels, flying pieces, dust, container contents and smart rig glows gave three.js sRGB colours as if they were linear, so all were drawn too pale. Now converted.
- The sun-like key light (`src/render/scene.ts`) was blocked by the ceiling for the room (it added 0 to a bench top) but not for rigs, which ignore shadows. It was the brightest light on every specimen. A room can now set `lighting.sun`; the training room has 0. Left out, it is 2.2 as before. The editor's lighting panel has the field.

**Decided:** room lamps unchanged. Brighter ceiling panels were tried (12, 20, 30) and wash sand out again.

**Checked:** browser, WebGPU, test bed, top face, RGB. Sand was 237 234 227, now 218 208 176 (table 216 195 142). Bedrock 169 166 163 (table 141 138 136). Clay 146 87 66 (table 122 70 48). Looked at the test bed, tensile, furnace (cold and hot), container, helmet, bridge, smart and hardness benches. No console errors. A test checks a specimen is drawn in its table colour. `npm run check`: green, 676 passed.

**Not done:** rigs still cast no shadow on the bench. Dark machines (the furnace, the tensile frame) have less contrast against the black laminate than before. Not checked: drop, impact, bend, press, projectile, mechanism, lay-up, scale, expansion, hot plate, multimeter; the building test room, which keeps its sun. Converting colours takes about 1 ms for 32,768 voxels on this Mac at worst; not timed on a phone.

## 2026-12-16: wood and rubber mat benches

**Asked (Paul):** before changing the bench lighting, a few bench variants, including wood tops and a green anti-slip rubber mat on a steel bench, both far less reflective than the default.

**Built:**
- `data/surfaces.json`: a surface can now set `roughness`, `specular` (share of the usual mirror reflection) and `metres` (texture at real size). All surfaces shared one roughness before. The old ones are unchanged.
- New `wood-top` surface; `rubber-mat` (not used by any room until now) redrawn with raised studs.
- Training room: bench J (test bed, bridge) has a wood top, bench K (drop, helmet, projectile) is steel with a 5 mm mat. The mat's top is at the old bench height, so the rigs did not move.
- `benchTopFor` picks the box nearest the bench's height, so broken pieces land on the mat, not in it.

**Checked:** in the browser, with each top's own colour blacked out so only mirror reflection is left (0 to 255, from eye height): laminate 17.6, wood 1.6, mat 0. No console errors. `npm run check`: see the last line of this entry.

**Not done:** lighting untouched, so pale grounds still wash out. The editor's bench tool still places a laminate top; change its surface and colour in the inspector, and add a thin box for a mat. Pieces landing on the mat were tested headless, not watched. Not timed on a phone.

`npm run check`: green, 675 passed.

## 2026-12-16: a softer clay for the test bed

**Asked (Paul):** "Sink, use softer clay": soft clay should sink under a 50 kPa building, so it differs from sand. This replaces "holds 50" in the entry below.

**Built:** "soft clay" in `data/materials.json` (id 38, `only: "testbed"`), 25 kPa, half the modelling clay's strength. The test bed's clay ground uses it. The modelling clay is unchanged, so the press, helmet liners and parity are too. No solver change.

**Decided:** 25 kPa is the low end of what is usual for soft clay (25 to 50 kPa when squashed). The bed carries 25 kPa at rest, so 50 is a clear fail.

**Checked:**
- `npm run check`: 73 files, 672 tests passed, no em dashes, no remote fetches.
- The 4,000 kPa slab test takes about 45 s alone and timed out once at 60 s on a busy machine. It now has 180 s, and bedrock has its own test on the small bed. Same expectations.
- Browser, WebGPU, through the panel: sand holds 50 and sinks at 150; soft clay sinks at 50 and 150. `await lab.parity()`: all three cases `ok: true`. No console errors. Frames were driven by script, not watched at normal speed.

**Seen, not changed:** the bench lighting washes out pale grounds (sand and bedrock look nearly white). The clay's colour is dark so it still reads as clay.

## 2026-12-16: one joint rule for every rig

**Asked (Paul):** move the test bed and lay-up onto the helmet's joint rule, with physically right results; then "yes, change all three" to the test expectations below.

**Built:**
- Both solvers: a bond between two materials always fails at the lower stress. `StepParams.jointStress` and the old rule are gone (for one material the two are the same). The smart bench does not step the lattice, so nothing to move there.
- Test bed: "held" now means held at rest. The footing stops, the rig waits for the push to settle, and goes on down if it settled too low. Numbers in `data/tuning.json` `testbedRest`. The run ends once held.
- Panel: a 4,000 kPa building, the one that breaks a slab.

**Why the three tests changed:**
- Sand at 150 kPa read "held" because part of a moving footing's push is damping. At rest sand carries about 60 to 80 kPa, so "sank" was right and the rig was wrong.
- Soft clay at 50 kPa: "sank" came from steel's yield strain in the joint (12 kPa). It carries about 60 at rest. Now: holds 50, sinks at 150.
- Slab at 150 kPa (passed under both rules): a start-up jolt read as held, then as gave way, then the rig pushed until it broke. Now: holds 150, gives way at 4,000.
- Glass cross-ply: the order was never wrong (698, 359, 70 MPa); it broke the limit "under half of along". Half the plies alone give that, so the limit is now half of (along + across), 384.

**Checked:**
- `npm run check`: 73 files, 671 tests passed, no em dashes, no remote fetches.
- `await lab.parity()`: steel pull, clay press and small helmet all `ok: true`.
- Browser, WebGPU, through the panel: sand and clay hold 50 and sink at 150; clay also sinks at 400; slab and raft hold 50, 150 and 400 and give way at 4,000; bedrock holds all. Lay-up, along / cross-ply / across: carbon 1148 / 554 / 70 MPa, glass 701 / 357 / 70. No console errors.
- The pane's frames were driven by hand, so the runs were not watched at normal speed.

**Not done:**
- The slab's strength depends on the bed: on the tests' 12 cm bed it gives way at 2,000 kPa, on the game's 16 cm bed between 2,500 and 3,000.
- Sand has no friction or weight in this solver, so its figure is for ranking only.
- A held run can now take longer (slab at 50 kPa: 729 batches, about 12 s at 60 frames a second). Not timed on a phone, a school laptop or the CPU fallback.

## 2026-12-16: helmet scene

**Asked (Paul):** "start the helmet scene next".

**Built (PLAN 3.10):**
- `src/sim/helmet.ts`, `data/helmet.json`: the helmet (shell, liner, open at the top), the drop, foam bond rules. Bench kind `helmet`, `helmet-1` at [3.2, 0.92, 0.6], behind the mechanical group.
- `src/specimen/helmet.ts`: anvil, posts, the head (whole, or half when cut), the fall. `RigView.cut`.
- Panel: Shell, Liner, Liner thickness, Drop height, Cut in half (on at first). Readouts: peak, the 250 g limit, the same drop bare-headed, stopping distance. Notebook measures `peak`, `stopping`, `mass`.
- `data/materials.json`: "helmet foam" (id 37, `only: "helmet"`, so other benches do not offer it).
- Both solvers: `StepParams.jointStress`, off by default (in a spare uniform slot). Parity case "small helmet".
- Tests: `tests/sim/helmet.test.ts` (6).

**Checked:**
- `npm run check`: 73 files, 669 tests passed, no em dashes, no remote fetches.
- `await lab.parity()`: steel pull, clay press and small helmet all `ok: true`.
- 1.5 m drop, 25 mm liner, bare head 428 g. ABS shell: helmet foam 207 (same on CPU and WebGPU), rubber 262, packaging foam 270 (crushed through), modelling clay 274 (crushed through), oak 404, no liner 359. Helmet foam under steel 269, under glass 266. ABS and helmet foam: 10 mm 192 (crushed through, just), 35 mm 227; from 3 m, 259.
- Hand check: a 73.6 J drop into 0.6 MPa foam under a 9 cm head should stop in about 18 mm at about 165 g. The rig gives 9 mm and 207 g: the right size, on the stiff side.
- Browser, WebGPU, phone and 1280x800: runs, graph, cut view, notebook entry, no console errors. Concrete over helmet foam from 3 m cracks at the crown; a bare glass shell from 3 m shatters. 22,626 voxels at about 6 ms a batch of 25 steps; a run is about 140 to 220 batches, so 2 to 4 s at 60 frames a second. The pane was hidden, so the frames were driven by hand and the fall itself was not watched at full speed.

**Not done:**
- A thicker liner does not help at 1.5 m (the foam never uses its depth); it should from higher up. Not scanned.
- On the CPU fallback a run takes minutes. Not timed on a phone or school laptop.
- The test bed and lay-up benches still use the old joint rule (PLAN 3.10).
- Once the head stops on the anvil the helmet is not broken any further.
- Wording is a placeholder for Paul.

## 2026-12-15: rising load on the bridge

**Asked (Paul):** "add a load that keeps rising until it breaks".

**Built:**
- `src/sim/bridge.ts` `BridgeOptions.rising`: the cart parks at mid-span and the load doubles every `rising.double` steps from the bridge's own weight, until the bridge collapses (or holds 50 t, status "held"). The load waits while the sag grows more than 5 times faster than the load does. Numbers in `data/bridges.json` `rising`. No solver change.
- Load select: "Rising until it breaks", for every design and "My design". Graph: kg against mm of sag. Readouts: "Broke at", load per gram of bridge. The weights on the cart grow with the load.
- Notebook measures `breakLoad` (kg) and `loadPerGram` (g), usable as job evidence; a rising run records no `carried`.
- Two new tests (`tests/sim/bridge.test.ts`, now 15).

**Checked:**
- `npm run check`: 72 files, 663 tests passed, no em dashes, no remote fetches.
- Headless, full span, flat deck: foam 1.8 kg, rubber 5.6, glass 122, oak 325, mild steel 7,155. Warren truss: oak 568, glass 1,007. (Before the small-sag rule below; oak re-run in the browser gave the same 325.)
- Why the load waits: without it the glass deck read 184 kg though it cracked at about 125. Oak was 344, against 326 when the load rose half as fast; with the wait it reads 325.
- Hand check: an oak deck held at both ends should yield right through at about 230 kg in bending, then carry more as it sags and pulls tight; 325 is in keeping.
- Browser, WebGPU, 1280x800: oak deck broke at 325 kg, glass Warren at 1,021, oak "My design" at 754; notebook entries right; no console errors. Phone size: the panel and the start of a run. The pane was hidden, which slows its frames, so these runs were driven by calling `lab.benches.update()` directly; 1.8 ms a batch.
- Found and fixed there: a deck settling under its own weight made the load wait at the start; sags under 0.2% of the span (about 1 mm) no longer count.

**Not done:**
- The load is at mid-span only. "My design" in oak holds 754 kg there, yet a 500 kg cart crossing it fell through near the far end, where its top chord is missing.
- The foam and rubber decks sag a tenth of the span rather than snap; they still read "collapsed".
- Not timed on a school laptop or a phone, or on the CPU fallback, where a run takes minutes.
- Wording is a placeholder for Paul.

## 2026-12-15: bridge builder

**Asked (Paul):** "add the bridge builder next".

**Built:**
- `src/sim/bridge.ts`: `Member` (joint to joint on a grid), `jointGrid`, `jointAt`, `toggleMember`, `customDesign` (type "custom"), `frameVoxels` (what the budget counts), `BridgeOptions.custom`. `data/bridges.json` `builder`: joints 8 voxels apart, 3 rows above the deck, members 2 thick, budget 2,400 voxels (Warren truss: 2,272), label "My design".
- `src/bench/builder.ts` + `builder.css`: an overlay with the bridge's side as an SVG grid of joints over the deck and banks. Pick a joint, then another, to add a member; the same pair again takes it away. A guide line follows the pointer; a meter shows the budget used and refuses a member that would go over. Keys: arrows move a cursor, Enter or Space picks, Escape drops the pick or closes (keys do not reach the bench or the player). Saved in localStorage (`materials.bridge.built`).
- Panel: "Build your own" button under Design; Done selects "My design" and rebuilds the bridge. New CSS tokens `--accent`, `--warn` in `src/game/game.css`.
- Tests (`tests/sim/bridge.test.ts`, now 13): joint positions, toggling a member either way round, the budget fits the Warren truss, a built truss is much stiffer than the deck alone.

**Checked:**
- `npm run check`: 72 files, 661 tests passed, no em dashes, no remote fetches.
- Browser, phone size: tapped out a 12-diagonal truss; the budget stopped the last two top-chord members. Done selected "My design" (15 members, 4,752 voxels). Desktop: oak, 500 kg: the built truss collapsed about 290 mm along, where its top chord stops. Keys: arrows, Enter, Space and Escape (twice: drops the pick, then closes; the bench stays open). No console errors.
- Bug found and fixed on the way: picking on click lost taps, because hovering redrew the joints under the finger; now picks on press and hover only moves the guide line.

**Not done:**
- One saved design per browser, not per student or per bench; no names, no sharing, not in the notebook entry beyond "My design".
- Members only above the deck (no deck truss or arch below), one thickness, the same frame on both sides.
- Builder help text is placeholder wording for Paul.

## 2026-12-15: bridge scene, the first "thing in action"

**Asked (Paul):** "start the bridge scene" (after the reviews: bench tests are not the endgame, things in action are).

**Built:**
- `src/sim/bridge.ts` + `data/bridges.json`: a 48 cm scale-model bridge (96 x 12 voxels of 5 mm, deck 2 thick) clamped by two banks, in four designs built by rule (flat deck, side walls, Warren truss, tied arch). No curve: the lattice's own bonds bend, yield and break. A cart's weight rides as a dead load on the deck voxels under its wheels (their gravity scale goes up), eased on, then rolled bank to bank. Sunk past 10% of the span = collapsed; loose pieces fall as debris (`release: "free"`).
- Lower global damping for this rig (0.0008): with mass scaling a slender deck crept for 20,000+ steps at the benches' 0.01.
- `Experiment.nodeFChanged` and `GpuSolver.writeNodeF()`: the bench re-uploads node weights after a read, like `nodeUChanged`. The solver step is unchanged.
- `src/specimen/bridge.ts`: banks with a stone face, the gap down to the bench top, a cart with a stack of weights sized by the load.
- Wired as bench kind `bridge`: panel (Material, Design, Load), readouts (mass, load per gram of bridge, cart position, sag now and deepest, status), measures (sag, mass, load carried across), editor label, `rigs.json` (drawn at real size). `bridge-1` on bench J at x -2.5 beside the test bed, behind the mechanical checklist, with its own camera.
- `tests/sim/bridge.test.ts` (9 tests, about 28 s; a 48-voxel span so they settle fast): every design is one connected piece, mirror-symmetric, with a full deck; mass from voxels; sag doubles with load; a glass truss sags under a fifth of a glass deck; glass deck collapses at 500 kg and steel holds; a cart rolls bank to bank and the run ends.
- PLAN 3.9 and a decisions row.

**Checked:**
- `npm run check`: 72 files, 657 tests passed, no em dashes, no remote fetches.
- Browser (WebGPU, 1280x800): oak flat deck, 500 kg: cracks at the left bank, breaks into pieces, the cart drops into the gap. Oak Warren truss, 500 kg: across, 12 mm deepest sag, the sag graph a smooth hump. Glass tied arch, 200 kg: across, 0.13 mm. No console errors. `await lab.parity()`: both cases ok.

**Not checked or not right yet:**
- Numbers are approximate: an oak deck sags about 1.8 times beam theory (a 2-voxel deck is coarse; lattice E reads about 20% low). Rankings are right. PLAN 3.9 says so.
- "Show stress" did not visibly colour the bridge in two runs; not looked into.
- Not tried on a phone, or on the CPU fallback (26,000 steps of 2,500 to 6,000 voxels will be slow there).
- The tied arch is heavy (1.7 kg in glass), so "load per gram" favours the truss; the designs are not equal in material the way the bend sections are. Paul to decide whether they should be.
- No station or job uses it yet. Student-facing wording (design labels, status words) is placeholder UI text; Paul may want to rewrite it.

## 2026-12-15: quick fixes from the two reviews

**Asked (Paul):** "Yes, quick fixes", after the two inkling-2-mini reviews (`docs/reviews/2026-12-14-inkling-gpu0.md`, `-gpu1.md`; read and spot-checked 2026-12-14: most findings held; borosilicate E, acrylic and polycarbonate impact and the "dead code" in measures.ts were wrong claims).

**Built:**
- Phone: a Notebook button above Use on the touch layer (`TOUCH_BUTTONS` in `src/ui/hints.ts`); the start text, the status line and the bench prompt are worded per device (no keys on touch, no promised jump or sprint buttons). Tests in `tests/ui/hints.test.ts`.
- Jobs board: the evidence list shows only runs that can back one of the job's needs (that bench, with that measure), the same rule `submitJob` uses (`evidenceFor` in `src/notebook/rows.ts`).
- `data/materials.json` note: elongation is the plastic stretch; rubber's 0 is explained (its stretch is elastic; the bench reads UTS / E). The data panel never shows that column, so students never saw a wrong number; my 2026-12-14 summary said otherwise and was wrong.
- `tests/sim/tests.test.ts`: the four tensile checks now pull the lattice itself (`latticePullTest`, new) instead of reading the curve, which made them unable to fail. All four pass against the voxels' own force.
- Voxel budget: `buildLattice` refuses more than `maxVoxels` (40,000, `data/tuning.json`); the 32-cubed press and the biggest tensile bar fit (`tests/sim/budget.test.ts`).
- GPU against CPU: `src/sim/parity.ts` runs a steel pull past yield and a clay press on both solvers with the same step params and compares positions, force and broken bonds, with pass bands. In the game console: `await lab.parity()`. Headless tests cover the comparison (`tests/sim/parity.test.ts`). Rule added to AGENTS.md.
- The GPU1 review file had two em dashes (the model ignored its brief); replaced with colons so the check passes.

**Checked:**
- `npm run check`: 71 files, 648 tests passed, no em dashes, no remote fetches (the em dash check was rerun after the review fix).
- Browser, phone size: start text "Buttons: use, notebook."; status "Stick to walk, drag to look."; the Notebook button opens the notebook and Close brings the controls back.
- Browser, WebGPU: steel pull 5.7e-6 voxels and 7.8e-5 of the force apart after 2,000 steps; clay press 3.0e-3 voxels and 0.8%. Clay was traced: under 1e-5 until the platen yields the block, then 3.4e-3 from 3,000 steps to the end of the run (5,251 steps), flat. Read as a node or two yielding a step apart in 32-bit floats; both cases ok.

**Open:**
- Parity is not in preflight (no GPU in Vitest). A headless Chromium with WebGPU could run it; not tried.
- Still from the reviews: no stations or jobs for the bend, mechanisms, drop, projectile, layup and smart benches; the phone bench panel still covers the rig; `?unlock=1` and `?at=` work in production.
- Next planned: one "things in action" scene (a bridge) to prove the approach.
- Not committed: `docs/reviews/` and the frozen review checkout `.swarm/worktrees/review-938744b` (ignored by git).

## 2026-12-14: mechanisms bench, and two reviews on the V100s

**Asked (Paul):** "add the mechanisms bench next", and run independent reviews of the state of the work on both V100s (inkling-2-mini through Pi on the Linux machine), naming areas to improve. His direction: "Bench tests are not the endgame, being able to see properties and materials in action is": bridges, helmets, vehicle shells, tools, furniture, with a playful, destructive feel.

**Built:**
- `src/sim/mechanisms.ts`: `ratios` (VR, MA, efficiency, drum direction), `camLift` (eccentric, pear, heart, snail), `mechanismTest` (a solverless rule: 240 frames lift the crate by the setup's lift, or turn the cam twice). Data in `data/mechanisms.json`: 14 setups, loads 1 to 50 kg, part efficiencies, rig sizes.
- `src/specimen/mechanisms.ts`: the machine drawn and moved each frame: lever on a fulcrum with an effort arrow, pulley block with hand-over-hand pull rope, gear trains with teeth (idler and compound) or a belt, a crank, a drum and a jib pulley so the crate does not hide the gears, cams extruded from their profile with a follower rod.
- Wired as bench kind `mechanism`: types, units, measures (MA, VR, efficiency, follower lift), panel (Mechanism and Load selects; no material, size, steps, exaggeration or stress controls), readouts, editor label, `rigs.json` (drawn at real size: the crate is 100 mm).
- `data/rooms/training.json`: `mechanism-1` on bench I at x 0.7 with its own camera; the multimeter moved from x 0 to -0.5. Locked behind the mechanical checklist.
- `tests/sim/mechanisms.test.ts` (26 tests): VR, MA and efficiency per type; idler direction; compound ratios; belt direction; cam shapes; every lifting setup run to the end reads its lift, VR, MA and efficiency and does more work in than out; effort in proportion to load; the crate rises; cam runs.
- Reviews: frozen checkout `.swarm/worktrees/review-938744b` (the pushed commit, so the reviewers do not see this work in progress). Briefs `.swarm/briefs/review-2026-12-14-gpu0.md` (simulation, data, tests) and `-gpu1.md` (player experience and Paul's direction). Pi print mode, `--thinking medium`, read-only tools, 2 hour cap. Output to `docs/reviews/2026-12-14-inkling-gpu0.md` and `-gpu1.md`; sessions in `.swarm/sessions/review-gpu*`.

**Checked:**
- `npm run check`: 68 files, 639 tests passed, no em dashes, no remote fetches.
- Browser (desktop size, entered through the mobile start): class 1 lever reads VR 3, MA 2.9, 97%, 34 N effort for 98 N; class 2 lever, 4-rope pulley block, idler gear winch with jib and heart cam (20 mm at 90 degrees) all drawn and moving. No console errors.

**Open:**
- The cam profile and follower contact were not inspected close up.
- The setup labels are mine; Paul may rename them. No training station or client job uses the bench.
- The bench camera is still fairly far back for a 100 mm crate.
- Reviews running at the time of writing; read them before planning the next phase.

## 2026-12-14: bending bench (HL structures)

**Asked (Paul):** "add the HL structures bending bench next".

**Built:**
- `src/sim/bend.ts`: beam sections from voxel rows (`sectionProperties`: area, I, furthest fibre, plastic modulus), `bendCurve` (load against mid-span deflection) and `bendTest` (a three-point bend rig). Data in `data/beams.json`: 5 mm voxels, 160 mm span, five 16-voxel sections, working loads 10 N to 5,000 N, 10 simulated seconds a run.
- Wired as bench kind `bend`: `BENCH_KINDS`, `SAMPLE_UNITS` (mm, N), measures (stiffness N/mm, highest load N, safety factor), panel (Section and Working load selects, no Size select), readouts (deflection, load, stiffness, second moment of area, highest load, working load, safety factor), rig view (reuses the impact machine), editor label, `rigs.json` display height.
- `data/rooms/training.json`: `bend-1` on bench C at x -3.55, beside the impact rig (moved from -4.2 to -4.85). Locked behind the mechanical checklist like the drop and projectile benches.
- `tests/sim/bend.test.ts` (41 tests): equal areas, I = b d^3/12 and plank on edge 16 times the flat plank, I-beam highest I; curve stiffness, snap load and collapse load; every bench material reads its theory stiffness and peak within 3% and 2%; ranking of sections; safety factor; a glass beam ends in 2 pieces and a steel beam in 1 (CPU solver).

**Checked:**
- `npm run check`: 67 files, 613 tests passed, no em dashes, no remote fetches.
- Browser (WebGPU): steel square bar 31,000 N/mm, 13,000 mm4, 12,000 N, safety factor 120 at 100 N, bent into a V, one piece. Glass I-beam 72,000 N/mm, 88,000 mm4, snapped at 5,500 N, halves dropped off the supports. Hand check of the I-beam I: 88,333 mm4. No console errors.

**Open:**
- On a phone the panel covers most of the rig (true of the other benches too).
- The rise from first yield to collapse uses the rectangle's moment-curvature shape for every section; close, not exact.
- No training station or client job uses the bench yet; the wording is Paul's.
- Student-facing section labels ("Plank, laid flat" and so on) are mine; Paul may want to rename them.

## 2026-12-14: mechanical benches read material curves

**Asked (Paul):** after a review showed the bench numbers were wrong for many materials (probe of all 29: concrete as stiff as aluminium, titanium as ductile as copper, steel 371 J in impact, hardness copied from the lattice), "Yes, use curves".

**Built:**
- `src/sim/curves.ts`: tensile, compression, impact and hardness curves from the table. Tensile hardening starts a little under the yield so the 0.2% offset yield lands on the table value. Shapes and rig timing in `data/curves.json`.
- `data/materials.json`: new `impact` column (Charpy J, 10 mm notched bar, typical values) for every bench material; `hardness` replaced with handbook HV (oak 4, granite 700, glass 550, alumina 1500 and so on); polystyrene foam is brittle in tension (yield = UTS 0.2 MPa, elongation 0). Note text updated, including that aluminium is a 6061-T6 type and titanium a Ti-6Al-4V type.
- `tensileTest`, `pressTest`, `impactTest`, `hardnessTest` read the curve through `curveReader`, which never skips a corner or a break between readings. Every rig reaches its break in the same simulated time (glass no longer crawls, rubber no longer stops at 50%). The graph stops at the break; the crosshead, platen or striker then moves on a little so the pieces part.
- `src/sim/cut.ts`: `cutPlane` (tensile at the narrowest gauge row, or a seeded row for brittle bars; impact through the notch) and `crumble` (brittle press blocks break into chunks about 3 voxels across). `Experiment.cuts` carries the cut bonds; the bench cuts the same ones in the GPU copy (`GpuSolver.writeBonds`, after `readBonds`).
- Lattice break strains are multiplied by 1000 on these rigs (`buildLattice` `breakScale`) so only the curve breaks a specimen.
- Bench: small batches below `Experiment.fineStrain` (replaces the fixed 0.5% rule); press readout shows "Compressive strength" (0.2% offset, or the crush peak) instead of "Stress at 2%". Rubber reads no compressive strength: it springs back.
- Tensile rig headroom follows `Experiment.maxStrain` (rubber pulls to 200%).
- `tuning.hardnessFactor` and `stressAt` removed (unused now).
- Lunchbox job: impact need lowered from 10 J to 1 J, so PP (2 J) and HDPE (2.5 J) still pass and acrylic (0.15 J) fails, as before.

**Tests:** `tests/sim/curves.test.ts` (new): every bench material reads back E, yield, UTS, elongation, compressive strength, impact energy and hardness within 2 to 5%; real rankings (glass about as stiff as aluminium, copper more than twice as ductile as titanium, granite harder than steel, polycarbonate ten times tougher than acrylic); the voxels really part (steel and glass bars in two, glass impact bar split at the notch, concrete crumbles, steel block stays whole). Old lattice calibration tests for press, impact and hardness removed, and the scratch test that compared stored hardness with the lattice indenter (circular). Preflight green, 572 tests.

**Checked in the browser pane (WebGPU, phone size):** mild steel tensile 200 GPa, 400 MPa, 25%, bar in two pieces with a gap; glass 70 GPa, 50 MPa, 0.071%, two pieces; concrete press 30 MPa, 75 pieces of rubble; glass impact 0.1 J and steel 100 J, both split and thrown to debris; hardness granite 700 HV, oak 4 HV. No console errors.

**Not verified / open for Paul:**
- The impact and hardness values in the table are typical figures I chose; check the ones you know (especially timber, plastics and the ceramics).
- Steel's lattice necks near the top grip, so that is where the cut lands. The numbers are right; it may look odd.
- The impact curve's fall after the peak is a straight line. Real ductile Charpy curves are rounder.
- Plastic elongations in the table (0.3 to 0.5) are still lower than real PP, HDPE and polycarbonate (1 to 6); unchanged.
- How the bar breaking and the rubble look to you; frame rate with the pane on screen.

## 2026-12-08: tensile testing machine model

**Asked (Paul):** "The tensile test makes no sense as a model." Built by the `tensile` builder on the DGX Spark's Qwen 3.8 Flash Next (24 min, merged as 65a04ad), card in `docs/plan/tensile-machine.md`.

**Builder:** `createTensileRig` in `src/specimen/tensile.ts`: base housing (the drive) with a fixed lower crosshead, two round columns, a fixed top crosshead, a moving crosshead with collars on the columns carrying the load cell and the top grip, wedge grips whose jaws close on the grip ends from both sides, and a clip-on extensometer. Tests in `tests/tensile/`.

**Lead:**
- Wired it into `src/specimen/index.ts` for tensile and layup (the builder could not: the ownership file still gave `index.ts` to P11's `turn`). The old `createTensileMachine` is removed.
- The extensometer sat above the moving crosshead: its update added the whole grip spacing instead of the stretch. Its marks now sit a quarter of the way in from each grip and share the stretch. Test added.
- The moving crosshead ran into the fixed top crosshead after a break: headroom was grip + 3 voxels, but pull tests run to 50% strain. Headroom is now half the gauge plus 2. Test added.

**Checked in the browser pane:** mild steel on tensile-1 before, at 12% strain and after the break (crosshead stays under the top crosshead, extensometer on the gauge); carbon fibre plate on layup-1, jaws fit the wide plate. Preflight green.

**Not verified:** Paul's eye on the proportions.

## 2026-12-08: fragments at fracture, chips, stress toggle

**Asked (Paul):** shards were few and only came after total failure, not at fracture; make the stress colours a toggle; the hardness bench scatters fragments well.

**Found and fixed:**
- Any debris piece of 64 voxels or more was drawn as one voxel-sized cube (its collider is one box, and the drawing used the collider's parts). Both glass impact halves shrank to a cube each. Every voxel of a piece is now drawn (`voxelOffsets`, tested); the collider is unchanged.
- The impact bench released pieces when the run ended, about 1,200 steps after glass splits (split at step 400, done at 1575 on the CPU). `Experiment.release` "end" is now "split": every piece goes as soon as the specimen is in two or more.
- Chips: when brittle pieces (elongation 0) are released, every cracked voxel throws `chipsPerVoxel` grains. Debris grains now use the hardness dust's kick and gravity in lattice units (`grainKick` 20, `grainGravity` 80 in `data/debris.json`); before, their kick was 0.05 voxels per second, so they barely moved.
- "Show stress" checkbox on the mechanical bench panels, off by default, kept from bench to bench. Off: material colour, still darkened where bonds broke.

**Checked in the browser pane (WebGPU):** glass impact releases about 0.6 s after Run, both halves land on the bench drawn whole, chips scatter and settle. Projectile 2 mm glass at 100 m/s: through at 99.7 m/s, shards and chips under the sheet. Mild steel impact with Show stress on shows the stress tint; off shows plain steel. Preflight green, 537 tests.

**Not verified:** whether the chip amount and spread look right to Paul; frame rate with the pane on screen.

**Also started:** the `tensile` builder (Qwen 3.8 Flash Next on the DGX Spark) on a proper tensile testing machine model, card in `docs/plan/tensile-machine.md`.

## 2026-12-07: P11 builders merged, lead fixes

**Asked:** run the P11 builders on the loaded Qwen 3.8 Flash Next model (Inkling was down), up to three at once.

**Builders (merged in order turn ff2d80b, debris 003bb3c, projectile 91e74ae):**
- turn: each voxel drawn with the best-fit turn of its live bonds (`fitTurn` in `src/specimen/maths.ts`). It costs 7.7 ms on the 32k-voxel press, so turns are worked out every other frame. Tests in `tests/turn/`.
- debris: each released piece is a Rapier body (one collider per voxel, a box past `compoundMaxVoxels`), one instanced mesh for all of them, dust grains over the caps, frozen after 2 s asleep. Tests in `tests/debris/`.
- projectile: launcher rig (frame, barrel, ball flying in over about 0.3 s), Ball and Speed selects, readouts. Tests in `tests/projectile/`.

**Lead, after the merges:**
- Debris tuning moved to `data/debris.json`.
- `benchTopFor` (`src/bench/top.ts`): debris lands on the room's own bench top prim when one is under the bench, else a 1 m plate. Tested.
- Hot plate melts layer by layer: once a layer melts, the heat moves up to the next layer (the rig's node temperatures are written back to the GPU), and the run ends when the bar has melted down. The bar sinks into its puddle as it goes.
- Debris cap counted only one release at a time. The projectile releases every 100 ms, so 194 bodies piled up and frames took about 50 ms. The caps (64 pieces, 4,000 voxels) now count what is alive; the rest becomes dust. Test added.

**Checked in the browser pane (WebGPU, pane hidden so frame rates are throttled):** 12 mm ball at 100 m/s into 2 mm glass goes through at 99.7 m/s, 259 voxels handed to debris, 64 bodies; the bench update takes 1.3 ms and the physics step 0.07 ms once the shards settle. Copper on a 1400 C plate melts down in about 2 s. A steel impact bar bends with turned voxels; glass impact halves fly and land on the bench. Preflight green, 536 tests.

**Not verified:** frame rate with the pane on screen; Paul's eye on how the shards, the turned voxels and the melting look.

## 2026-12-07: P11 lead core (builders not started)

**Asked:** start P11 (docs/plan/P11.md): voxels that turn, pieces that fly, hot plate melting, a projectile bench.

**Lead (3ad3f87, 4d10d87):**
- Ball contact in both solvers: `StepParams.sphere` ([x, y, z, radius], lattice units); params block 128 to 144 bytes; each free node reports its push on the ball in `out[2]`. Tests: `tests/sim/sphere.test.ts`.
- `src/sim/islands.ts`: `findIslands` (pieces joined by live bonds, with true mass, centre, pinned, and motion rescaled from the inertial to the true mass). `GpuSolver.readBonds()` copies the bond list back for it.
- `Experiment.release` ("end" for impact, "free" for projectile), `Experiment.throw` (how a piece leaves, since the lattice only creeps), `Experiment.detach` (the rig stops counting pieces handed to debris). The bench hands pieces to `src/debris/` (stub: draws them where they were) and hides them in the rig view (`RigView.hidden`, `RigView.voxels`).
- Hot plate: `HOTPLATE_TEMPS` select (100 to 1400 C); a bar that melts ends the run with status "melted" and no conductivity.
- `projectileTest`: a 4 cm sheet clamped on four edges, steel balls of 6, 12 and 20 mm at 5 to 100 m/s, energy kept as on the drop tower; readings energy absorbed, dent, went through, exit speed. New bench kind `projectile`; `projectile-1` in the training room beside the drop tower (drop-1 moved from x 3.2 to 2.4). Launcher rig is a stub that draws only the ball.
- Builder briefs `.swarm/briefs/p11-{turn,debris,projectile}.md` and ownership written.

**Checked in the browser (WebGPU in the app's browser pane):** a glass impact bar breaks and every piece goes to debris; 12 mm ball into 1 mm aluminium matches on CPU and GPU (10 m/s held, dent 1.13 mm on both; 100 m/s through, 12.60 and 12.64 J left); 100 m/s into 2 mm glass on the GPU shatters it and goes through at 99.6 m/s with 259 shards released. Preflight green, 488 tests.

**Not done:** the three builders. The Inkling servers were not answering on 2026-12-07 (spark 8092, linuxaimachine 8082 and 8083 refuse connections; both machines are up in Tailscale). Debris does not move yet (stub), voxels do not turn yet, the projectile bench has no frame, launcher, ball or speed selects, or readouts yet.

## 2026-12-07: free camera at a bench

**Asked:** zoom in and move the camera during bench tests; the fixed view was too far from the specimen.

**Done:** once the camera arrives at a bench it hands over to three.js's OrbitControls (already bundled with three, nothing new installed), centred on the bench's view target. Drag turns about the specimen, wheel or pinch zooms, right drag or two fingers moves. Keys: arrows turn and tilt, + and - zoom; they do nothing while a panel field has focus, so the sliders and selects keep their arrow keys. Limits live in `BENCH_VIEW` in `src/bench/camera.ts`: 0.05 to 3 m from the target, tilt a little under level. Leaving the bench drops the controls, and the next visit starts from the bench's own view again. `viewKey` is tested.

**Checked (headless Chromium as a touch device, since it cannot capture the mouse):** on tensile-1 the view starts 0.96 m out; eight wheel ticks bring it to 0.42 m; a drag turns it round the specimen; the keys stop at 0.05 m and 3 m; Escape leaves and removes the controls. No page errors.

**Not verified:** pinch and two-finger move on a real phone or tablet; the start distance itself is unchanged (`defaultCamera`, 0.9 m back), say if it should start closer. No on-screen hint for the controls yet; that wording is Paul's.

## 2026-12-04: P10 training editor panels, and the bench cursor

**Asked:** start P10, and fix the cursor vanishing at the first test UI when changing options.

**Cursor (01df800):** a click on the canvas while a bench panel or the notebook was open asked for pointer lock again, which hides the cursor. `Input.lockAllowed` now gates that click, and the game says no while a bench or the notebook is open. Test in `tests/core/input-lock.test.ts` fails without the fix. I could not reproduce the original in the browser pane (it refuses pointer lock), so this is the likely cause, not a confirmed one.

**Lead (724a2da, 5c8364a):** editor kinds item, station, job, line and training; `doc.rename` follows every reference in one undo step; removing an entry drops its references (`src/editor/training/refs.ts`); outliner groups Checklist, Stations, Jobs, Lines, Induction; id rename row; `?at=<item>` starts the game with everything that item needs done; the editor's Play saves first.

**Builders, one per server:** steps on V100 gpu0 (item and station panels, loop-free requires, pass condition with its goal sentence), jobs on V100 gpu1 (job needs with their sentences, voice line Play that says "no file", induction order), flow on the Spark (Sequence view in play order, what each item opens, warnings, Play from here). Merged in that order, preflight green after each.

**Lead fixes after merge:** inspector styling for the new lists (rows on one line, buttons that match the editor, blue requires chips), the job word choices now show their words beside the checkboxes (they were bare boxes), the item's station picker lists stations already in another item as greyed options instead of a paragraph each, "Used by:" reads as one line, and Sequence fills a phone screen.

**Checked (headless Chromium, the pane's WebGL had stopped):** the pull station, mechanical item, lunchbox job and induction panels and the Sequence view at 1280 and 375 px, no page errors.

**Not verified:** Play from here opening the game at that item (unit tested through `startAt`), rename following references in the browser (unit tested), the line audio Play button with a real file.

## 2026-12-04: P9 buildings from CAD (core, builders, browser check)

**Asked:** start P9 (Paul will model the building in Fusion and lay out doors, lights and benches on it), using the Spark and both V100s.

**Lead (4da6112, 7cf4d13):** `Facility.models` (file under `public/models/`, pos, rotY, scale in metres per file unit, upAxis, collide); `src/model/` loads OBJ, STL, glTF, FBX, 3MF, USDZ with three.js loaders; one Rapier trimesh collider per solid model; a room may be models with no shell. Sample building `public/models/sample-building.obj` (mm, Z up; `tools/make-sample-building.mjs`) and room `building-test`. Door drawing moved to `src/doors/` (`createDoorView`); `PickHit.cast` for tools that measure.

**Builders, one per server:** model on the Spark (materials kept and lit, meshes merged by material, 500 000 triangle limit, `suggestScale`), editor on V100 gpu0 (Add model, model inspector with units, up axis and solid, problems, move and turn), doors on V100 gpu1 (Fit door tool, door with frame, handle and lock light that slides or swings open). Merged in that order, preflight green after each.

**Lead fixes after merge:** the editor camera opens a room with no shell (it had NaN bounds); Fit door scans across the wall line, so a click that lands on the floor beyond a doorway still fits (new test); the tool starts its search 1 m above the floor under the click; `window.lab.facility` for testing; Vitest and the dev watcher skip `.swarm/` (swarm now keeps worktrees in `.swarm/worktrees/`); `wrangler.jsonc` so Workers Builds stops generating its own config (the deploy failed on the Worker name).

**Checked in the browser:** the sample building draws and is solid (walking into the south wall stops at z 4.43, the doorway lets you through); the editor opens it, the inspector reads 120 triangles, 16 x 3.4 x 10 m, millimetres, Z up; Fit door on the south doorway gives pos (0, 1.1, 4.9), size 1.2 x 2.2 x 0.2, exactly the opening; a locked training-room door shows panel, frame and handle and swings open on `openDoor`.

**Not verified:** FBX, 3MF and USDZ loading (no sample files); Add model through the file picker (needs a real click on a file dialog); Fit door on a Z wall in the browser (unit tested only); every door thinner than 0.3 m swings rather than slides, which is all of them at 0.2 m. P9 is done when Paul's own export walks with doors, lights and benches.

## 2026-12-04: tool steel row is now annealed tool steel

**Asked:** Paul said to change the tool steel row, since hardened tool steel absorbed the most impact energy (649 J) though it is brittle in real life.

**Done:** id 22 is now "annealed tool steel": yield 380 MPa, tensile 650 MPa, elongation 15%, compressive 380 MPa (was 1500, 1800, 2%, 1500). Hardness re-measured by the indenter: 235 HV (annealed tool steel is about 200 to 250). Impact now 380 J, beside mild steel (371) and titanium (360); stainless leads at 388. The id is unchanged, so saved notebooks still match.

**Not done:** no hardened tool steel row. At 2% elongation the lattice still gave it 649 J, so a hard, brittle steel needs a change to the impact model, not just a table row.

## 2026-12-03: P8 more materials and a data panel

**Asked:** start P8. PLAN.md had no P8; Paul chose more materials plus a data panel.

**Lead (158d5fd):**
- 16 materials (ids 21 to 36): stainless steel, tool steel, brass, titanium, lead, borosilicate glass, alumina ceramic, brick, pine, MDF, plywood, PP, HDPE, nylon, polycarbonate, polystyrene foam. 29 bench materials, grouped by family in the material select. Hardness measured by the indenter. All pass the all-material calibration tests.
- Selection data on every row: family, cost ($/kg), embodied CO2 (kg/kg), recyclable, biodegradable, food contact, toxicity. Rough typical values, said so in the table note. `src/training/selection.ts`.
- Job needs can be selection data (`DataNeed`), read from the table with no evidence. Second example job "lunchbox" ([Paul] text): food contact yes, recyclable yes, impact at least 10 J.
- Fixed two P7 measure bugs: stiffness read far low for metals that yield early (stainless 38 GPa, lead 0.6), now fitted up to the knee; compressive strength read 0 for brittle blocks (it took the stress after crushing), now the peak up to 2%. The bench's stiffness readout uses the same fit.

**Swarm:** notebook. Spark refused connections, so it ran on the V100 (4 min): a Data tab (sortable, family filter, sticky name column on a phone) and tick/cross marks for data needs on the job board.

**Checked in the browser:** Data tab at 375 px with no sideways page scroll, sorted by cost and by food contact, filtered to plastic; lunchbox marks for PP (all met) and acrylic (food contact and recyclable not met); stainless steel on the tensile bench reads 240 GPa on WebGPU (the lattice reads mild steel 20% high too). 398 tests green.

**Open, for Paul:** tool steel row changed (see 2026-12-04). Check the selection numbers you know better. Lattice limits as before: strengths read about 25% high for steels and brass; alumina reads 970 HV (handbook about 1500).

## 2026-12-03: P7 training and jobs

**Asked:** start P7. Done when the full basic training is playable.

**Lead (ce51cb0, cc7c173, c0d0115, 6a6d924, and the ranking fix in this commit):**
- Room data: `checklist`, `stations` (pass by a run, an answer within a tolerance, or a ranking), `jobs` (needs on measures, evidence from the notebook), `lines`, `induction`, and `requires` on benches. Validated in `validateTraining`.
- `src/training/`: `measures.ts` (named measures per bench kind), `notebook.ts` (local, capped at 200 entries of 150 points), `engine.ts` (pure: stations, items, doors, bench locks, jobs, progress in localStorage).
- `main.ts`: finished runs go to the notebook and the engine; locked benches say "Locked"; doors open; N opens the notebook; `?unlock=1` opens everything.
- Training room: material properties (scale, furnace, expansion, hot plate, multimeter), then chemical (container), then mechanical (tensile yield answer within 20%, press, impact ranking of mild steel, oak and glass, hardness). One client job: a bracket needing tensile strength at least 250 MPa and density at most 3000 kg/m3. Every word a student reads is [Paul].

**Swarm:** hud (Spark, 23 min): checklist panel, station cards, subtitles with audio, toasts. Notebook (Spark, 74 min, after a first try on the V100 died at once on a malformed tool call): notebook view with graph, delete and clear, job board.

**Fixed after merge:** station card answers now go through the game's handler, so doors open (hud request). No pause overlay over the notebook (notebook request). A failed job can be submitted again (the view hid Submit). The ranking list started in the answer's order, so Check passed at once; it now starts alphabetical and never in the listed order.

**Played through in the browser** (fresh progress, phone size, WebGPU): induction subtitles, the "Locked" prompt, every station, the storage door, every bench unlocking in order, a wrong and a right yield (269 MPa measured, as on CPU), the ranking, and the job failing for mild steel with a plain reason, then passing for aluminium. 337 tests green.

**Not done, for later:** no audio files yet (subtitles only). The training editor has no panels for checklist, stations, jobs or lines; it keeps them when saving. Blind "sample A" stations are not built. The default press material is modelling clay, so the press station passes on a near-zero reading.

## 2026-12-03: scratch test and dust on the hardness bench

**Asked:** scrape into surfaces on the hardness bench, removing voxels that act like dust or sand when the load is strong enough. Paul chose a scratch mode plus dust, with a rule-based cut.

**Built:**
- `src/sim/scratch.ts`, `data/scratch.json`: a solverless scratch rig. A 90 degree diamond stylus at 1, 10 or 100 N slides along a 40 x 10 x 15 block of 0.1 mm voxels. Groove width w = sqrt(8F / (pi H)). Too light a load on a hard material cuts nothing.
- `hardness` in `data/materials.json`: HV as the lattice indenter measures it. A test keeps it within 20% of the indenter.
- `src/specimen/dust.ts`: capped, seeded grains that fall, land and roll into heaps with steps of at most one grain (about 45 degrees). Cut voxels, and voxels the indenter knocks fully loose (damage 1, so it works on WebGPU too), become grains. Tuning is in `rigs.json` under `dust`.
- Bench: a "Test" select (indent, scratch at each load). The size and steps rows hide for scratch. Readouts: load, slid, groove width, cut away, status. Notebook measure: `groove`, in mm.
- 328 tests green. Checked in the browser: copper at 100 N gives a 0.7 mm groove with dust over the top and the plate. Glass indented on WebGPU leaves a crater and 130 grains.

**Limits, for Paul:** it is a rule, not stress. Rubber is cut too easily, because real rubber springs back. Clay is gouged right through at 1 N. The stylus mesh is small at the scratch scale. The default hardness camera is too far to see a groove. Existing bug, not fixed: the broken-voxel shrink reads the bond list, which only updates on CPU.

## 2026-12-03: P6 smart materials and composites

**Asked:** start P6.

**Lead (7fbafaf, a099c0a):**
- **Materials:** epoxy, carbon fibre, glass fibre, nitinol, PZT, photochromic glass and bismuth telluride. They carry an `only` field, so the general benches and their calibration use `BENCH_MATERIALS` and are unchanged.
- **Lay-up bench:** an epoxy coupon with every other line of voxels in each ply made of fibre, at 0, 90 or 0/90, pulled in the tensile machine.
- **Smart bench:** six solverless rigs in `src/sim/smart.ts` with numbers in `data/smart.json`: piezo, shape memory, photochromic, MR fluid, ER fluid and thermoelectric. Each has its smart material and an ordinary one that shows no effect, plus one extra select. `Experiment.units` lets the graph axes change per behaviour.
- **Room:** layup-1 on the north wall, smart-1 on an island behind the start.
- Plan in `docs/plan/P6.md`.

**Swarm:** specimen (Spark, 27 min) did the lay-up view and the six smart rig views. Bench (V100, 14 min) did the selects and readouts. Both merged with no requests. Neither could see screenshots, so I checked every rig myself.

**Results (CPU tests; WebGPU checked in the game for the lay-up):**
- Carbon fibre at 0 peaks at 1160 MPa (WebGPU 1100 to 1130), 0/90 at 390 (370), 90 at 48 (48). Glass at 0 peaks at 700 (701). Plain epoxy reaches 75.
- Stiffness at 0: carbon 83 GPa (WebGPU 84), glass 28.
- Piezo: 100 N gives 50 V, in proportion to the force; glass gives none.
- Shape memory: nitinol goes straight in 90 C water, half way at 60, not at 40; steel stays bent.
- Photochromic: the UV lamp takes the lens to 26% light through and it fades back to 83%; sunlight darkens it less; a desk lamp and plain glass do nothing.
- MR fluid at 0.5 T: 20 N on the blade, thousands of times more than with no field. ER fluid at 3 kV/mm: about 15 times weaker.
- Thermoelectric: 0.051 V per K, 4 V at 80 K; copper gives none.
- 288 tests green.

**Decided on the way:**
- No +45/-45 lay-up. In this lattice the diagonal fibres scissor and leave the epoxy pulled in tension, so it came out no stronger than 90. A real one is 2 to 3 times stronger, because the epoxy carries it in shear.
- Epoxy is slightly ductile (4% elongation, as real epoxy). As brittle, its cracks ran into the glass fibres and halved glass's strength.
- The smart rigs are rules, like the P5 container, not lattice physics.

**Fixed after looking in the browser:**
- The fluid cup, hot plate and press base were drawn sunk into the bench.
- The MR coil was hidden inside the fluid.
- The thermoelectric module and the lens filled the view.
- A snapped coupon read "done" instead of "broke", and WebGPU missed the 90 degree peak between readings.

**Not verified or open:**
- Stiffness along the fibres reads about a third below the rule of mixtures. The bonds between fibre and epoxy take the epoxy's stiffness.
- The pane was hidden while I checked, so the game ran at about 2 frames a second. I fast-forwarded the smart rigs from script and did not judge their real-time pace.
- The piezo voltage does not leak while the squeeze is held. The reverse effects (piezo moving under a voltage, a thermoelectric module cooling) are not shown. The nitinol wire is one-way.
- Panel explanations are still [Paul].

## 2026-12-03: P5 scale models and chemistry

**Asked:** start P4, then go on to P5 (this entry is the P5 half).

**Lead (a539bf2, plus the pour fix):**
- **Materials:** sand and granite.
- **testbed:** a steel footing pushed into sand, soft clay, a concrete slab on sand, an oak raft on sand, or bedrock. It eases to a stop the first time the ground pushes back with the building's pressure (held). It sinks if the ground never does before half the footing's height, or gives way after holding. The graph is settlement against time.
- **drop:** a plate on two supports, pushed slowly. An energy count stands in for the falling weight.
- **container:** solverless rules in `src/sim/container.ts`. Contents from `data/contents.json` eat wet wall cells, with seeded pits, and drain through holes by Torricelli's law. The clock is days while the walls hold and real time while they leak.
- **Room:** three benches. The test bed has a bird's-eye camera.
- Plan in `docs/plan/P5.md`.

**Swarm:** specimen (Spark, 15 min) did the glass box, model building, drop tower, contents tint and capped pour stream. Bench (V100, 10 min) did the solverless loop, options and readouts. Both merged with no requests.

**Results (CPU tests, WebGPU identical):**
- Test bed at 150 kPa: sinks in sand, the slab cracks and gives way, bedrock holds.
- Test bed at 50 kPa: sand holds, clay sinks.
- The oak raft holds 400 kPa.
- Drop tower (1 kg): glass and concrete break from 10 cm; steel and aluminium dent under 1 mm; acrylic holds from 10 cm and breaks from 1 m.
- Container: acid eats a steel can through in about 70 days and it pours out at about 10 ml/s for 3 s. Aluminium goes faster; salt water only thins steel in 5 years; glass is never touched.
- 243 tests green.
- In the game on WebGPU:
  - the sand bed sank under 150 kPa, with 90% of the ground cracked;
  - glass broke from 0.5 m;
  - the can leaked at 70 days and emptied.

**Decided on the way (four tries at the test bed):**
- Loading by weight crept far too slowly, because mass scaling makes the steel footing very heavy.
- A servo that backed the footing off cracked the ground.
- Readings taken at rest needed moves below float32 precision on bedrock.
- So the footing is pushed at 0.1 voxels/s and stops on first contact with the building's pressure.
- The ground's push lags the footing a lot on stiff ground (bedrock read 1900 kPa under 400). It is kept off the panel.
- The box walls hold only the ground under the top layer, so a slab lies on the sand instead of spanning the box.
- **Pour fix:** the step that opened the first hole was days long, and draining over all of it emptied the can in one frame. Draining now runs at most 1/60 s per step.

**Not verified or open:**
- Loose sand and debris have no contact (open question 1).
- Settlements are right in kind and small in size.
- From the bench camera, the pour stream can be hidden behind the can when the hole is in the back wall.
- Panel explanations are still [Paul].

## 2026-12-03: P4 heat and electrics

**Asked:** start P4, then go on to P5.

**Lead (aa35663, de968cb):**
- **Heat field in both solvers.** Temperature is node state float 9. Bonds lengthen with heat, weaken toward the melting point and break at it. Heat conducts through intact face bonds and goes to the air through open faces. Heat tags hold nodes at a set temperature. `StepParams.heatDt` is a heat clock apart from the motion clock; 0 keeps the P3 rigs unchanged.
- **Materials** gained conductivity, specific heat, expansion, melting point and resistivity.
- **Rigs:** furnace, expansion, hot plate, multimeter. The multimeter solves the bar as a resistor network.
- **Room:** four new benches in the training room.
- Plan in `docs/plan/P4.md`.

**Swarm:** specimen (Spark, 15 min) did the glow colours, the puddle, the four rig views and the thermal camera. Bench (V100, 14 min) did the options, readouts and furnace select. Both merged with no requests.

**Results (CPU tests, WebGPU identical):**
- Expansion: all 11 within 0.2%.
- Hot plate conductivity: all 11 within 3%.
- Multimeter resistivity: all 11 within 1%. Metals read; the rest read OL.
- Furnace: aluminium melts at 800 C, copper at 1200, steel at 1600. Concrete, oak and rubber never melt.
- In the game on WebGPU:
  - aluminium melts at 660 C;
  - expansion reads 23 x 10^-6 /K;
  - copper reads 400 W/(m K) and 1.7e-8 ohm m.
- 205 tests green.

**Decided on the way:**
- The expansion bar floats free and is measured end to end. A clamped end stopped it growing sideways and cracked concrete.
- The bath warms over 20 times the bar's own heating time; a fast bath cracked concrete too.
- The furnace warm-up is counted in steps of the heat clock, not motion steps.

**Not verified or open:**
- No latent heat.
- Melted voxels are drawn as a puddle but stay in place in the solver (open question 1).
- Oak and rubber get hot instead of burning.
- The multimeter handles one material per specimen.
- Hot plate times show in seconds, even for hours.
- On a phone-width window the bench panel covers the rig. This was already so in P3.
- Panel explanations are still [Paul].

## 2026-12-02: brittle materials under pressure

**Asked:** fix the brittle materials before P4 (PLAN.md open question 4).

**Built:** a squeeze rule in both solvers. Node state is now 12 floats
(`STATE_STRIDE`); the third vec4 holds the node's most compressed bond
strain. A bond's tensile break strain grows by `tuning.squeeze` (2) times
the two nodes' squeeze beyond that break strain; the threshold keeps a
pulled bar unchanged. Brittle crush strains scaled by `tuning.crushFactor`
(1.25). The param travels in the uniform's old padding slot.

**Why the first tries failed:** the average bond strain missed the
block's corner columns, which bulge about 3 times more than the middle,
so the first bonds to break were corner diagonals. The most compressed
bond catches them. Without the threshold, glass got stronger in tension
too (64 MPa at squeeze 1.5).

**Bench fix found on the way:** the panel sampled once per batch (up to
512 steps), so glass read 0 HV and the press missed the crush peak.
`Experiment.maxBatch` (press 25, impact 25, hardness 10) caps the batch;
the press panel gained "Peak stress".

**Results (CPU tests, WebGPU identical to one decimal):** press glass 730,
concrete 38, cast iron 840, acrylic 141 (within 30%); hardness glass 380 HV,
ranking glass, cast iron, steel, aluminium, copper, acrylic, ABS, rubber,
clay; glass still snaps at 50 MPa in tension; impact oak now 84 J (yields
in bending), cast iron 3.1, glass 1.1, concrete 0.13. 138 tests green.
In the game on WebGPU: glass 380 HV, press peak 740 MPa, impact 1.1 J.

**Not verified or open:** one crushFactor fits the four brittle materials
only to 30%; glass hardness is about 30% under the handbook value; the
press now runs about 10 s at the default size because of the batch cap.

## 2026-12-02: P3 core equipment merged

**Asked:** start P3.

**Plan:** the p3-scout's draft was reviewed and rewritten (`docs/plan/P3.md`).
The draft's falling hammer and separate indenter could not work (the solver
has no contact between separate bodies, and mass scaling makes falls slow),
and its hardness numbers were not handbook values.

**Lead (259e000, 8fdf27d):** `impactTest` (notched Charpy-size bar on two
supports, striker driven down at mid-span), `hardnessTest` (a 2 by 2 square
of the top face pushed in), `scaleTest` (cube settles on the pan, gravity
raised for stiff blocks because their self-weight strain is below 32-bit
precision, reading divided back). `BENCH_KINDS`, `Experiment.specimen`,
`SAMPLE_UNITS`, `src/sim/results.ts`. Press fixes: the floor started half
a voxel inside the block (the P2 "peak at zero strain"), the platen now
eases in, and the plastic-volume push is scaled by each bond's compressive
yield strain with `compressFactor` 0.3 (steel squashes at 252 MPa, was
460). Calibration suite `tests/sim/calibration.test.ts`. Editor places all
five bench kinds; the training room has impact-1, hardness-1 and scale-1 on
the south wall, and the player start moved to [0, 0, 0.5].

**Swarm:** specimen (Spark, 17 min) and bench (V100, 7 min). Both merged.

**Lead fixes after merging (a50da43):** rigs centred on the bench; the
impact machine redrawn as a drop tower (the pendulum arm could not follow
the bar down, and the bar sank through the bench); scale cubes keep their
true relative size.

**Checked in the browser (WebGPU):** impact steel 350 J, peak 26 kN, bar
bends into a V under the striker; hardness steel 130 HV; scale aluminium
2 cm cube 21.6 g and 4 cm cube 173 g, both 2,700 kg/m3; press steel 240 MPa
at 2% with press readouts only. Preflight green, 137 tests.

**Not verified or open:** brittle materials under pressure (PLAN.md open
question 4: glass crushes at about 180 MPa, concrete reads 51, glass reads
softer than steel); copper squashes 30% high; the bench camera stays 0.9 m
back, so the small rigs are small on screen; the hardness graph has few
points at high steps per frame; benches were entered through `window.lab`,
not the start screen. Student-facing wording on the new panels is still to
write ([Paul]).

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
