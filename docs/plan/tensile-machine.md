# Tensile machine model

Asked (Paul, 2026-12-08): "The tensile test makes no sense as a model."
Built by one builder (role `tensile`) on the DGX Spark's Qwen 3.8 Flash Next.

Status: built and merged 2026-12-08. Layout: the moving crosshead carries
the load cell. The lead wired it into `index.ts` and fixed the
extensometer marks and the crosshead headroom (HANDOFF.md).

## Why it looks wrong now

`createTensileMachine` in `src/specimen/machines.ts` is a thin base, two
square posts, a flat slab for a crosshead and two flat blocks for grips.
The grips do not wrap the dog-bone's grip ends, nothing shows how the
crosshead is driven or where the force is measured, and the slab floats
above the specimen.

## tensile

Owns `src/specimen/tensile.ts` (new), `tests/tensile/`,
`docs/requests/tensile.md`, and in `src/specimen/index.ts` only the lines
that create, place, update and dispose the tensile rig (search
`tension`). Also remove `createTensileMachine` from `machines.ts` once
nothing uses it. Profile `browser`.

1. **A universal testing machine, built from three.js primitives**, the
   same way the other machines are (`machines.ts`, `launcher.ts`), units
   in voxels:
   - a base housing (the drive) with the fixed lower crosshead on it;
   - two round columns (lead screws), with a fixed top crosshead and a
     load cell (a short cylinder) under it, or the moving crosshead
     carrying the load cell; pick one layout and say which;
   - the moving crosshead rides on the columns (collars round them);
   - wedge grips top and bottom: a grip body with two jaws that close
     on the specimen's grip ends (the `grip` rows at each end, 3 by
     default) from both sides in x, so the specimen is visibly held;
   - optional: a clip-on extensometer on the gauge length, two small
     arms and a body, following the gauge as it stretches.
   Proportions like a real bench-top machine: the specimen fills most of
   the gap between the grips, columns a little taller than the travel
   needs. The whole rig must stay within about 2.2 times the specimen's
   length tall and look right at the bench's view distance.
2. **Motion:** `createTensileRig({ length, width, depth, grip })` returns
   `{ group, update(topY, bottomY), dispose() }`. topY is the mean y of
   the pulled rows (group 2), bottomY of the held rows (group 1), in
   voxels. The top grip, moving crosshead and its collars follow topY;
   the bottom grip stays. Keep it allocation free per frame.
3. **Wire it** into `src/specimen/index.ts` in place of the old machine,
   for `tensile` and `layup` (the layup bench uses the same pull test on
   a flat plate: check the jaws fit a wide, thin specimen too).
4. **Tests** in `tests/tensile/`: the jaws' inner faces touch the
   specimen's sides (within 0.1 voxel) for a dog-bone and a layup plate;
   the top grip and crosshead move with topY and the bottom grip does
   not; the rig height stays within the limit.
5. **Look at it:** tensile-1 with mild steel before, during and after
   the break, and layup-1. Screenshots in your report, compared with the
   old machine.

No new words a student reads. Plain labels only if any.
