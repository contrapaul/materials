# Requests: tensile

## 1. Wire createTensileRig into src/specimen/index.ts (blocked: turn owns the file)

The `.swarm/ownership` file lists `src/specimen/index.ts` under both `turn`
(P11) and `tensile`, and the guard resolves it to `turn`, so I cannot edit it.
My card owns the tensile-rig lines there. Please apply the edits below (or
grant `tensile` the path). Everything else in the file is untouched by me; the
`createTensileRig` object exposes `.group`, so the machine group chain and
`tension?.dispose()` need no change.

The rig is in `src/specimen/tensile.ts` (already committed). Its contract:
`createTensileRig({ length, width, depth, grip })` returns
`{ group, update(topY, bottomY), dispose(), specimenLift, ... }`. `length` is
the gauge length in voxels (free rows between the grips), `width`/`depth` are
the grip-end cross-section extents in x and z, `grip` is the rows each grip
holds.

Edits (all in `createRigView`):

1. Imports: drop `createTensileMachine` from the `./machines` import list,
   add `import { createTensileRig } from "./tensile";`.

2. Declaration (~line 95):
   `let tension: ReturnType<typeof createTensileRig> | null = null;`

3. Creation (~line 116). `maxX`, `maxY`, `maxZ` are already computed above.
   Held rows are contiguous from y = 0, so the grip row count is the highest
   held row + 1:
   ```ts
   if (exp.kind === "tensile" || exp.kind === "layup") {
     let grip = 1;
     for (let i = 0; i < L.n; i++) if (L.nodeU[i * 4 + 1] === 1) grip = Math.max(grip, L.cell[i * 3 + 1] + 1);
     tension = createTensileRig({ length: Math.max(1, maxY - 2 * grip), width: maxX, depth: maxZ, grip });
     mesh.position.y = tension.specimenLift; // lower crosshead sits under the held rows
   } else if (exp.kind === "press") {
   ```
   (The `mesh.position.y = tension.specimenLift;` line lifts the specimen so
   the base/lower crosshead clears its bottom rows; it is in the same block.)

4. Update (~line 440). Track the held rows' mean y alongside the pulled rows.
   Add next to `meanTopY`/`topCount`:
   `let meanBottomY = 0, bottomCount = 0;`
   In the per-node loop add an else branch:
   ```ts
   if (L.nodeU[i * 4 + 1] === 2) { meanTopY += pos[i * 3 + 1]; topCount++; }
   else if (L.nodeU[i * 4 + 1] === 1) { meanBottomY += pos[i * 3 + 1]; bottomCount++; }
   ```
   Replace the `if (tension) { ... }` body:
   ```ts
   if (tension) {
     const topY = topCount ? meanTopY / topCount : height;
     const bottomY = bottomCount ? meanBottomY / bottomCount : (gripGuess - 1) / 2;
     tension.update(topY, bottomY);
   } else if (press) {
   ```
   If `grip` is not in scope in update, use `bottomCount ? meanBottomY/bottomCount : height*0.1`
   as the fallback (the held rows never move in practice).

5. After the wiring lands and nothing uses it, `createTensileMachine` can be
   removed from `src/specimen/machines.ts` (I own that file and will delete it
   once index.ts stops importing it).

## 2. Ownership conflict

Resolve the `src/specimen/index.ts` double-claim (`turn` vs `tensile`) so the
tensile wiring can be applied by the tensile role rather than by request.
