# Graphics plan: from flat to real (approved 2026-12-17, clean lab look)

**Asked (Paul):** broadly improve the graphics and make them feel more
realistic; things are very flat and bland. Work with Qwen3.8 Flash Next
(dgx-spark) and Inkling on the two V100s. Plan first.

**Aim:** chunky voxel objects in a believable workshop: light with a
direction, shadows that ground things, metal that looks like metal, machines
on the benches. The feel of Teardown, never its art, name or levels.

## Why it looks flat (measured in the training room)

- Nothing casts a shadow. 95 meshes are set to, but no light in the room
  can: two area lights (three.js cannot shadow them), a point light with
  shadows off, and even fill from everywhere (hemisphere 0.9, ambient 0.55).
  The sun is off there because the ceiling blocked it. Rigs and specimens
  are not set to cast or receive at all.
- Metal has nothing to reflect (no `scene.environment`).
- All 38 materials share one finish: roughness 0.65, no metalness
  (`src/specimen/index.ts`). Steel, glass and foam differ only in colour.
- Benches are empty until used, because a rig is only made on entry.
- Textures are colour only: no bumps, no change in shine. Steel, tile,
  concrete and laminate are stretched over each face.

## What a live trial showed (browser only, no code changed)

- Shadows and reflections alone change the feel most. The bridge deck reads
  as steel and the rigs sit on the benches.
- Ceiling spots alone leave corner benches dark, so the bench in use needs
  its own lamp.
- Strong light bleaches the wood and the mat; fill must come down as the new
  lights come up.
- Metalness 0.9 turns the mild steel car nearly black: metals need a lighter
  base colour or less metalness.
- A bright blue stripe in the reflection map turned the car blue: keep the
  map neutral.
- Cost on this Mac at 2560 x 1600, 12,900 voxel car: 3.0 ms a frame now,
  4.1 with reflections and lights, 4.9 with one shadow light, 5.9 with three.
  Not measured: phone, school laptop, 40,000 voxels.

## Steps

Each step lands on its own, with the full check green and before and after
pictures from the same five spots (room, car, helmet, tensile, bridge), on
`high` and `low`.

| Step | What you see | How | Done when |
|---|---|---|---|
| G1 Light and shadow (built 2026-12-17) | Everything grounded; a lamp over the bench in use | Shadow spots at the ceiling fixtures and a bench lamp; fill turned down; rigs, specimens and pieces cast and receive. Shared by game and editor (the editor makes its own lights today) | Every bench has a shadow under it; the rig in use is never in the dark; `low` still runs without shadows |
| G2 Reflections and finishes (built 2026-12-17) | Steel glints, aluminium is bright, oak and foam stay matt, glass looks like glass | Neutral reflection map made in code; `finish` values per material in `data/materials.json`; per-voxel metalness and roughness in one mesh | Steel, oak, glass and foam are easy to tell apart in grey; "Show stress" and heat colours unchanged |
| G3 Machines on every bench (built 2026-12-17) | The room looks like a working lab from the door | Each bench shows its own rig, still, with default settings; swapped for the live one on entry | No empty bench top from the door; opening and leaving a bench leaves no double |
| G4 Surfaces with depth (built 2026-12-17) | Grain, tile seams, trowel marks, studs that catch the light | Bump and roughness maps drawn in code from the painters we have; real size on every surface | Steel grain is the same size on a leg and a shelf; nothing shimmers when walking |
| G5 Machines with shape (built 2026-12-18) | Rounded edges, feet, bolts, screens, painted bodies | Shared machine parts with `RoundedBoxGeometry`; a small set of machine paints | Each machine is recognisable in silhouette and stands out from its top |
| G6 A room with a story (built 2026-12-18) | Visible light fittings, shelves, pipes, floor markings, warning stripes | Room data only; signs say `[Paul]` | Benches all reachable; phone frame time unchanged within 10% |
| G7 Break it with style (built 2026-12-18) | Dust puffs, chips, sparks from metal, soft contact shading, a little glow on hot things | Extend the capped dust and debris; contact shading (`GTAOPass`) and bloom on `high` only, with a switch | Caps hold; `medium` and `low` never load the effects |

G1 to G3 fix the causes and come first. Stop and look together after G3:
it may change what G4 to G7 need to be.

## Rules for all steps

- Numbers go in `data/render.json`, `data/materials.json` and
  `data/surfaces.json`. `src/sim/` is not touched.
- Nothing fetched, no AI images, no new packages. Textures stay drawn in
  code; photo textures only if G4 disappoints, and only if Paul agrees.
- Preset budget: `low` no shadows, reflections only; `medium` one shadow
  light (the bench lamp); `high` all of it.
- Frame budget: 16 ms on a phone at `medium`. If a step breaks it, that part
  moves up a preset.

## Who does what

| Who | Work | Why |
|---|---|---|
| Claude (lead) | G1, G2, G3; every merge; every browser check | These touch shared files (`scene.ts`, `specimen/index.ts`, `bench/index.ts`) |
| Qwen on dgx-spark | Builds G4, then G5, one brief per step in its own worktree; judges before and after pictures | It can see pictures, and has finished stepwise builds before |
| Inkling, V100 0 | Reviews each step's diff for light, shadow and frame cost; finds what breaks on `low` | Good at read-only review; stalled on a build on 2026-12-08 |
| Inkling, V100 1 | Finish values for the 38 materials with reasons; tests for G4's pure functions; room dressing data for G6 | Small, checkable pieces |

Nothing from a model is merged before Claude has read the diff, run the
check and looked at it in the browser.

What happened (2026-12-18): Inkling's two servers were offline for G4 and
G5. Qwen built G4. On G5 Qwen hit its hour limit early on, so Claude built
it and Qwen judged the pictures. On G6 Qwen drafted the room dressing in
4 minutes and Claude placed it. G6 needed two small additions to the
surface code beyond room data: a glowing light panel and hazard stripes.
On G7 Qwen wrote the pure sparks and puffs module and its tests from a
typed brief; Claude built the glow, the effects passes and the wiring.

## What the three reviews said (2026-12-16)

All three, separately, put shadows first, and all asked for a reflection map,
per-material finishes and textures with depth. Qwen and one Inkling ranked
machines on the benches in their top five; the other left it out as art
direction.

Decided where they differed:
- **Sun or ceiling spots:** spots. A sun through a ceiling lights the room
  from a place that is not there, and one shadow map over 14 x 10 m is soft.
- **One mesh per material family or one mesh:** one mesh with a finish per
  voxel. Splitting would break the numbering that cutting, hiding and broken
  pieces rely on.
- **Post-processing:** last, `high` only. One wanted it third, two not at all.
- **Rounded voxels:** no. Too costly at 40,000.

Claims that were wrong when checked: that the voxel layer casts no shadow
(`src/voxel/volume-mesh.ts` sets it), that texture size on boxes is broken
(it follows each box on purpose, so grain turns with it), and that bench top
colour is in `data/voxels.json` (it is in the room file).

## For Paul

- Look: Paul chose a clean, lightly used school lab (2026-12-17).
- Signs, posters and labels: wording is yours; `[Paul]` until then.
