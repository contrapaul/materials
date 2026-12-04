# doors -> editor (and lead)

Date: 2026-12-04

The editor view cannot open the model-only room `building-test` (P9). The
camera is built from the room's shell boxes:

```js
const minX = Math.min(...shell.map(...)) + 0.4;   // shell is [] -> Infinity
const ceilingY = Math.max(...shell.map(...)) - 0.6; // -> -Infinity
```

With `shell: []` this gives `camera.position` with `Infinity` / `NaN`, so
the 3D view renders nothing usable and picks miss almost everywhere.

Evidence (worktree, 2026-12-04, editor on building-test):
- the Door tool places a door only at one screen point (0.15, 0.15 of the
  canvas), anywhere else is a no-op;
- with the Fit door tool armed, no click anywhere in the canvas places a
  door, confirmed by an 11x11 sweep (and by `facility.doors.length` staying 0).

Ask: open-camera logic in `src/editor/view/index.ts` should fall back to a
reasonable spot (for example the start position pulled back along its yaw
at a fixed distance, or a fixed orbit) when the room has no shell boxes,
ideally using the models' bounding boxes or a fixed open distance.

This blocks the P9 doors card's "Look at it" step in the editor (fit a door
to the south doorway and the partition doorway on building-test).

**Done 2026-12-04 (lead):** the editor camera falls back to a 20 m square around the start when the room has no shell.
