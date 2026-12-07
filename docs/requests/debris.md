# Requests from `debris` (P11)

## Answers needed / lead's call

1. **Tuning numbers are in code, not `data/`.** `src/debris/tuning.ts` holds
   every debris number (caps, friction, damping, dust look), because the
   project rule says tuning numbers live in data files and `data/` is
   lead-owned. Move `DEBRIS` into `data/rigs.json` (or a new `data/debris.json`)
   if you want it there; nothing but `src/debris/` reads it today.
2. **Bench top is a guess.** The bench keeper passes
   `size: [1, 0.02, 1]` at the bench position. That is smaller than the
   drawn bench, so a piece thrown sideways leaves the plate and lands on the
   room floor (the room's own bench prims are solid, so it lands on
   something). If you can hand `createDebris` the room's bench top box (from
   the facility prims near `def.pos`), pieces stay on the bench. Nothing to
   change in `src/debris/`: it already uses whatever box it is given.
3. **Screenshots.** I cannot view images from this session, so the card's
   "look at it" step was done with numbers read out of the running page
   (body and instance positions) instead of eyes. The pictures are at
   `/tmp/debris/mid.png` (just after release) and `/tmp/debris/settled.png`
   (8 s later), taken on the impact bench with a glass bar at
   `http://localhost:5332/?unlock=1`. Someone with eyes should check the
   look: piece size against the bench, and whether dust grains read as dust.

## What I decided that the plan did not settle

- **One collider per voxel on one body, not one compound.** Rapier's
  `ColliderDesc.compound` is tried first; if building it throws (it does in
  this vitest setup, whose wasm heap is unreachable), the piece gets one
  cuboid collider per voxel on the same body. Same physics, and the headless
  tests can then check a piece's mass and balance with Rapier's own numbers.
- **Launch speed is capped.** `DebrisPiece.velocity` is lattice units per
  second, so at the model's scale (tens of times larger than the specimen)
  a piece leaves at tens of m/s while the room's gravity stays real: the
  glass shot out of the room in one frame. `launchCap` (2.5 m/s) and
  `spinCap` (15 rad/s) keep the direction and the spin and drop the
  fast-forward. Tuning numbers, `src/debris/tuning.ts`.
- **Pieces were skating, so they never slept.** Damping 0.08 let a piece
  coast several metres. `linearDamping` 2.5 and `angularDamping` 5 stop a
  shard within a few centimetres, which is what lets it sleep and freeze.
- **Dust grains land on the bench top only.** A grain that misses the plate
  falls and is removed 0.6 m below it, rather than heaping on nothing (the
  room's floor height is not known here).
- Pieces are drawn as cubes of the model's voxel size, capped pieces as
  grains 0.45 of a voxel, the hardness bench's `darken` for their colour.
