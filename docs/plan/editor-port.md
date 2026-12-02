# P2: editor port plan

For the `editor-scout` card in `docs/plan/P1.md`. This is the plan for
porting DART's level editor to the materials facility editor, so Paul can
build the facility in the browser: paint voxels, place equipment, set doors
with checklist conditions, and play the room in the editor.

Scope: DART's editor (`src/editor/`, `editor.html`, `src/level/validate.ts`,
`src/level/format.ts` in the dart repo) mapped onto the Facility format in
`src/core/types.ts`. No code is written by this role.

Phase 10 target (PLAN.md section 10): Paul builds a room and runs the press
in it. The P2 done-when is: Paul builds a room in the editor and plays it
from the editor.

Rule for the builders: port DART's editor with changes, not by copying it
paste-style. Weapons, Foamers, arenas, triggers, physics objects, models,
terrain, textures, sky uploads, buttons, pickups and props go. What stays is
the shape: outliner, inspector, palette, transform handles, undo/redo,
problems panel, maps screen, play-in-editor.

---

## 1. What the P2 editor must do

From PLAN.md section 5 (the map builder) and P2 in section 10:

- Place and edit: shell (read only, fixed boxes), prims (fixed furniture and
  trim: box and cylinder, solid or decor), the voxel layer (paint material
  blocks by fill), lights (point, spot, rect), lighting (ambient and
  background), player start, benches (tensile, press), doors (with
  checklist `requires`), and the level name.
- A live view with orbit, pan, zoom and transform handles (translate, turn,
  scale), like DART's.
- An outliner listing everything, a palette to arm a tool, and an inspector
  for the selection.
- Undo and redo (a command list, as in DART's LevelDoc).
- A Problems panel running the shared validator over the Facility
  (`validateFacility`, see below) on every change.
- Play in editor: press a key, walk the room, use the benches. The same game
  code runs in the editor as in the game (`src/game/main.ts`, refactored to
  be importable). Esc or a Back button returns to the editor.
- Save rooms as JSON files, downloadable. Paul builds and commits the rooms.
- Paul writes names, story and wording. The editor never invents strings;
  the room name is `[Paul]` until Paul types one.

Not in P2 (later phases or out of scope): a real checklist in the game (P7),
materials editor, stations and scripts, scale models, the pendulum and
hardness, equipment other than the benches (press, tensile tester),
triggers or conditions of any kind, terrain, physics objects, breakable
things.

## 2. File inventory

Per DART editor file: lines, what it does, and the call for P2.

Call legend: **as is** (port unchanged or with string-level renames),
**change** (port with changes noted), **drop** (do not port).

| File | Lines | What it does | Call |
|---|---|---|---|
| `editor.html` | 64 | Editor page: top bar (File menu, level name, undo/redo, snap, play, problems, hidden things, help, counts, status), outliner, inspector, palette, tool hint, handle bar, reset camera, dialogs. | change: same shape, lab file menu (New, Open, Export, Import), no asset/model rows. |
| `src/editor/main.ts` | 3325 | The page wiring: palette buttons, outliner build, inspector build, tool arming, pointer handling (pick, place, drag, resize, paste, paint, bucket), undo/redo, keyboard, dialogs, sky/light editor, play-in-editor, maps screen. | change: rebuild around the kept kinds; cut arena/trigger/physics/foamer/model/terrain/texture logic. This is the big one; it should start small. |
| `src/editor/doc.ts` | 480 | `LevelDoc`: pure document model with `Level` + command history (add/remove/change/rename/duplicate/setStart/setFields), undo/redo, `nextId`, `nextGroup`, `snapPrim`, `newLevel`, `SHAPE_SIZE`. | change: `FacilityDoc` with the same API but for Facility; entry kinds: shell, prims, voxels, lights, lighting, start, benches, doors. |
| `src/editor/view.ts` | 1153 | Three.js scene: sky, shell/prim meshes, markers, hidden ghosts, transform controls, raycast pick, paint ring, drag ghost, bucket hit. | change: keep scene + shell/prim/start/bench/door/light markers; cut foamer/pickup/spawn/zone/physics/model/terrain/buttons/props; voxel layer drawn as voxel blocks. |
| `src/editor/camera.ts` | 190 | `EditorCamera`: wheel zoom, middle drag pan, right drag look, `dolly`, `metresPerPixel`, `orbit`, `openCameraSpot`. | as is. |
| `src/editor/markers.ts` | 314 | Marker meshes for every entry kind (start, exit, foamer, pickup, spawn, prop, physics, door, light). | change: keep start, bench, door, light markers; drop the rest. Benches drawn as small blocks with a label sprite. |
| `src/editor/marker-mode.ts` | 15 | Handle mode rules for markers (rotate for upright things). | as is. |
| `src/editor/parts.ts` | 183 | Factories (`makeDoor`, `makeSpawn`, `makeFoamer`, `makePickup`, `makeProp`, `makeZone`), colour lookups, `dragPatch`, `MIN_SIZE`, handles. | change: `makeBench` (pos, facing, reach, camera), `makeDoor` for Facility, light factory helpers; drop foamer/pickup/prop/zone/spawn. |
| `src/editor/inspector.ts` | 242 | Inspector primitives (`label`, `numberInput`, `vecField`, `selectField`, `colourField`) and `buildPrimFields`. | change: same primitives, keep them; add `buildBenchFields`, `buildDoorFields`, `buildVoxelLayerFields`. |
| `src/editor/inspector-parts.ts` | 253 | Per-kind inspector field builders (foamer, pickup, door, prop, spawn, zone, start, exit). | change: keep start; add bench and door (with `requires`); drop the rest. |
| `src/editor/inspector-trigger.ts` | 301 | Trigger inspector. | drop. |
| `src/editor/trigger-parts.ts` | 208 | Trigger lists for when/do fields. | drop. |
| `src/editor/trigger-text.ts` | 48 | One-line trigger summary. | drop. |
| `src/editor/lights-editor.ts` | 198 | Light factory (`makeLight`), light inspector fields, `buildLightingSection` (ambient + sun). | change: point and spot and rect (rect needs RectAreaLightUniformsLib), ambient + background; drop sun/gi. |
| `src/editor/sky.ts` | 176 | Sky + start loadout inspector. | change: keep ambient/background section only; drop gradient/image sky (Facility uses `lighting.background` instead). |
| `src/editor/problems.ts` | 57 | Problems panel running the game validator; rows name ids; one click selects. | change: run `validateFacility` from the room role; keep the row-to-select behaviour. |
| `src/editor/rename.ts` | 151 | Rename rewrites the entry and every reference to it, one step. | change: same shape; Facility references are only doors/benches/lights/prims/voxels; keep the trigger-rewrite list small. |
| `src/editor/resize.ts` | 63 | Face-drag maths (`faceDirection`, `faceCentre`, `resizeFace`, `sizeText`). | as is. |
| `src/editor/clipboard.ts` | 188 | Box select, copy, paste, duplicate, groups (clip text format, `capProblem`, `idsInRect`, `pasteClip`). | change: keep for prims/benches/lights/doors/voxels; cut triggers and arenas. |
| `src/editor/group-transform.ts` | 124 | Selection turn/scale about the group centre. | as is. |
| `src/editor/nudge.ts` | 30 | Arrow-key nudge. | as is. |
| `src/editor/lock.ts` | 57 | Lock helpers (`lockedIds`, `movableIds`, `lockButton`). | as is (locks on prims, benches, doors, lights). |
| `src/editor/outliner-fold.ts` | 79 | Outliner fold state (module Set + localStorage). | as is. |
| `src/editor/icons.ts` | 36 | Toolbar SVG icons. | as is (add a bench icon). |
| `src/editor/open.ts` | 31 | Which room opens: `?open=<key>` or most recent. | change: `?room=<id>`. |
| `src/editor/play.ts` | 90 | Play URL (`arena.html?level=local:<key>&from=editor`), `acceptClose`, `spawnFor`. | change: `index.html?room=local:<id>&from=editor`; keep the close-message back channel. |
| `src/editor/store.ts` | 80 | Levels in IndexedDB (`listLevels`, `getLevel`, `putLevel`, `deleteLevel`, `pictureDue`). | change: rooms in IndexedDB, same API. |
| `src/editor/maps-screen.ts` | 168 | Maps screen dialog (list + search + built-ins as copies). | change: rooms list, same shape. |
| `src/editor/builtin.ts` | 24 | Built-in level opened as a copy. | change: built-in rooms opened as copies. |
| `src/editor/shell-to-prims.ts` | 87 | Shell boxes → solid prims (needed for a built-in copy). | drop: Facility keeps the shell read only; built-in copies open as read-only shell. |
| `src/editor/paint-tool.ts` | 200 | Paint tool state, swatch canvas, `buildPaintPanel` (radius, strength, mode). | change: paints voxel fills (material swatches from `data/voxels.json`), same panel shape. |
| `src/editor/bucket.ts` | 114 | `connectedSameLook` (flood), `fillTerrain`, `heaviestLayerAt`. | change: flood over voxel fills (connected same-material), drop terrain parts. |
| `src/editor/arena-build.ts` | 164 | Builds lock/wave/clear triggers from an arena spec. | drop. |
| `src/editor/arena-formulas.ts` | 212 | Saved arena formula recipes (IndexedDB). | drop. |
| `src/editor/arena-templates.ts` | 44 | Built-in arena template gallery. | drop. |
| `src/editor/assets.ts` | 191 | Saved assets (IndexedDB, file import/export). | change: optional P2b; for P2 only `makeBench` prefabs if wanted. Keep it out of v1. |
| `src/editor/asset-panel.ts` | 203 | Assets dialog. | change: drop in P2; kept only if lesson prefabs are added later. |
| `src/editor/blaster-fields.ts` | 124 | Blaster tuning fields. | drop. |
| `src/editor/blaster-tune.ts` | 149 | Tune panel. | drop. |
| `src/editor/tuning-fields.ts` | 171 | Foamer tuning fields. | drop. |
| `src/editor/tuning-panel.ts` | 148 | Foamer tuning panel. | drop. |
| `src/editor/buttons-editor.ts` | 89 | Button tool. | drop. |
| `src/editor/physics-editor.ts` | 84 | Physics object tool. | drop. |
| `src/editor/model-drag.ts` | 40 | Model drag patch. | drop. |
| `src/editor/models-editor.ts` | 394 | Model import/place/inspect. | drop. |
| `src/editor/terrain-editor.ts` | 373 | Heightfield terrain paint. | drop. |
| `src/editor/textures-editor.ts` | 202 | Texture upload/tile. | drop. |
| `src/editor/help.ts` | 165 | Help dialog (keys and panels). | change: rewrite for the lab; Paul writes wording. |
| `src/editor/files.ts` | 59 | Export/import JSON file, `exportFileName`, `readLevelFile`, `skyImageDataUrl`. | change: Facility JSON export/import; no model/sky data URLs. |
| `src/editor/editor.css` | 1185 | Editor theme (plain CSS, dark-ish). | change: keep structure and tokens; re-skin for the lab; no external fetch. |
| `src/level/validate.ts` | 897 | The validator: errors and warnings for a Level (bounds, overlaps, materials, cap checks). | change: `validateFacility` in the room role's slice; reuse DART's shape (errors with ids, warnings), but Facility-only checks (voxel material, duplicate ids, bench/start outside shell, start inside solid prim, door requires references an existing checklist id? see section 4). |
| `src/level/format.ts` | 616 | The Level type definitions. | change: the Facility type definitions in `src/core/types.ts` are the canonical contract; DART's Level file is not ported as a type. What is ported is the subset that maps onto Facility (section 3). |

## 3. DART Level maps onto the Facility format

DART's Level (`src/level/format.ts`) and the materials Facility
(`src/core/types.ts`) share field names on purpose, so most of DART's editor
panels can be reused for the Facility with little editing. What maps, and
what does not:

| DART Level field | Facility field | Notes |
|---|---|---|
| `meta` | `meta` | Same shape: `id`, `name`, `author`. DART also has `act`, `targetSeconds`, `accent`, `setting`, `start`; drop all of these. |
| `shell[]` (ShellBox) | `shell[]` (ShellBox) | Same: `id`, `pos`, `size`, `material`, `rotY`. DART ShellBox also has `shape` (box/ramp) and `rise`; Facility keeps boxes only. Ramps are dropped or split into slabs by the room role; the editor must not offer shape or rise. |
| `prims[]` (Prim) | `prims[]` (Prim) | Nearly identical: `id`, `pos`, `size`, `rot` (degrees, XYZ), `colour`, `behaviour`, `surface`. DART Prim has `shape` (box/ramp/wedge/cylinder/stairs) and `steps`; Facility keeps box and cylinder only. DART Prim has `behaviour` "breakable"/"hazard"/"decor"; Facility keeps "solid"/"decor" and "surface". `steps` and hazard fields do not exist. |
| `pieces[]`, `ambushes[]`, `arenas[]`, `doors[]` (arena), `foamers[]`, `pickups[]`, `spawnPoints[]`, `zones[]`, `presses[]`, `buttons[]`, `stations[]`, `triggers[]`, `sky`, `start`, `props[]`, `physics[]`, `modelAssets[]`, `models[]`, `textures[]`, `terrain`, `exit` | nothing | All of these go. The Facility has no exit (the game ends at the checklist, P7) and no triggers. |
| `lights[]` (LevelLight) | `lights[]` (FacilityLight) | DART lights: `kind` "point"/"spot", `pos`, `rot`, `colour`, `intensity`, `range`, `angle`, `softness`, `castShadow`, `hidden`. Facility lights: `kind` "point"/"spot"/"rect", `pos`, `rot`, `colour`, `intensity`, `range`, `rectSize`, `castShadow`. The Facility adds `rect`; DART `angle`/`softness` go (or can be added by the room role if wanted, but `range` covers most). |
| `lighting` (LevelLighting) | `lighting` (FacilityLighting) | DART: `ambient`, `ambientIntensity`, `sun`, `sunIntensity`, `sunYaw`, `sunPitch`, optional `gi`. Facility: `ambient`, `ambientIntensity`, `background`. Drop the sun and gi; add `background`. |
| `playerStart` (PlayerStart) | `playerStart` | Same: `pos`, `yaw` (radians). |
| `doors[]` (LevelDoor) | `doors[]` (FacilityDoor) | DART: `id`, `pos`, `size`, `rotY`, `colour`, `lock` ("none"/"trigger"/key colour). Facility: `id`, `pos`, `size`, `requires` (checklist item ids). The editor places a box and lists the required checklist ids; `requires` is Paul's data (checklist comes in P7). No door state is stored. |
| **nothing in DART** | `benches[]` (BenchDef) | New: `id`, `kind` ("tensile"/"press"), `pos` (bench top centre), `facing` (radians), optional `camera` {pos, target, fov}, optional `reach`. No DART equivalent. Editor needs a bench tool, a bench marker, and a bench inspector. |
| **nothing in DART** | `voxels[]` (VoxelLayer) | New: `size` (voxel edge, metres), `origin` (world pos of voxel (0,0,0)'s corner), `fills` ([x0,y0,z0, x1,y1,z1] inclusive with a material name from data/voxels.json). The editor needs a voxel paint tool (brush and fill) and a voxel inspector. |

New Facility-only checks and panels: the voxel layer (edit via the paint tool:
brush over a height field, fill by material; inspector lists the fills and the
voxel edge size), the benches (inspector: kind, pos/size? no: centre of the
bench top, facing, reach, camera), and the facility name.

The current geometry in `data/rooms/training.json` is the reference for what
this looks like. The room role is writing the fuller training lab (about 14 by
10 m, benches as prims, a locked door with one `requires`, a small voxel
feature); the P2 editor is how Paul builds that.

## 4. Editor-side contracts (to ask the room role)

- `validateFacility(f): string[]` is owned by the room role (`src/level/validate.ts`).
  The editor calls it and shows the problems with a click-to-select. The P2
  editor does not fork the validator.
- `buildFacility(f, scene, rapier, world)` is the build entry. The editor
  uses the same one in play-in-editor, so what you see in the editor matches
  what the game plays.
- The editor owns: `src/editor/`, `editor.html` at the repo root (next to
  `index.html`), and the editor CSS. The game stays at `index.html`.
  Editor code is TypeScript bundled by Vite, never fetched.

## 5. Risks

- **The game loop is hard-coded to the training room.** `src/game/main.ts`
  imports `data/rooms/training.json` directly. Play-in-editor needs the room
  out of the import. The lead should refactor `main.ts` to read the room from
  `?room=<id>` or from the store before P2 work starts. Ask in
  `docs/requests/editor-scout.md`.
- **The game has no benches-on-load path.** `Benches` is created over the room's
  `benches`; the editor can pass the same. Fine, but the bench camera entry
  (`enter`) and the bench exit must both work inside the editor's play mode.
- **No checklist in P2.** Doors with `requires` must be drawn and blocked in
  the game already (P1: "P1 only draws it and blocks the way"). The editor's
  job is to author the `requires` list. P7 is where the checklist and the
  pass conditions land. Do not wire a fake checklist in the editor.
- **Voxel painting is the hardest new tool.** DART's paint tool works on prims
  (box and cylinder), not on the voxel layer. The grid in DART is for prim
  placement; the voxel layer uses its own voxel grid. The editor must not
  reuse `paint-tool.ts` unedited.
- **No dynamic rect lights in DART's lights-editor.** `RectAreaLight` needs
  `RectAreaLightUniformsLib.init()` once, and rect lights have no range. The
  room role handles the build; the editor just needs to place and edit
  them.
- **The editor scene and the game scene will differ.** The game uses the
  same `src/render/` and `src/level/build.ts`; the editor adds an orbit
  camera, markers, ghosts and hidden ghosts. Keep them in `src/editor/`.
- **Large file.** DART's `main.ts` is 3325 lines. Do not port it whole. Cut
  it down at the start; the first P2 card is a small skeleton.
- **Fonts and colours.** The editor CSS must use the same tokens as the game
  (CSS variables). No external fonts.
- **IndexedDB means rooms are per-browser.** Export/import is the way rooms
  move between machines. That matches DART's model ("Nothing leaves the
  browser: sharing is by exported file").
- **Mobile.** The editor is desktop-only for Paul (he builds rooms on his
  laptop). The game stays phone-first.
- **Undo/redo must not touch the game.** The editor's command list is
  separate from the bench runtime. Undo in the editor never restarts the
  room.

## 6. Task cards for P2

Same shape as P1's cards. Each card has owned folders, numbered tasks and a
check. Merge order: `editor-shell`, `voxel-paint`, `equipment`, `play-in-editor`.

### P2-1 editor-shell (planner-leaning)

Owns `editor.html`, `src/editor/`, `docs/plan/editor-port.md` (this file).

1. Read this file. Copy the editor skeleton of DART (top bar, outliner,
   palette, inspector, view, camera, icons, store, maps screen, help) with
   the kept kinds only: shell, prims, start, benches, doors, lights,
   lighting, voxels. Nothing else.
2. Port `LevelDoc` → `FacilityDoc` with the same API (`add`, `remove`,
   `change`, `rename`, `duplicate`, `setFields`, undo/redo). Tests: the
   doc under Vitest, like `tests/sim` in the repo.
3. Port `EditorView` with the keeping markers. Shell read only, prims
   editable (box and cylinder), start marker draggable. No benches, no
   doors, no voxel layer yet.
4. Palette: Box, Cylinder, Light, Start. Inspectors for the kept kinds.
5. Problems panel running `validateFacility` (or the room role's provisional
   copy while the room role is still building). Problems name ids; one
   click selects.
6. Export/import JSON (Facility file), including `?open=<id>` and
   IndexedDB storage.
7. Check: `npm run check` (preflight) green; the editor builds, opens a
   built-in room as a copy, edits a prim, undo and redo work, export
   produces a valid Facility.

### P2-2 voxel-paint

Owns `src/editor/voxel-*`, `tests/editor/`.

1. Build the voxel paint tool on top of the shell: a paint brush (radius,
   strength, material swatches from `data/voxels.json`) and a fill (bucket)
   by material.
2. Store `fills` in the Facility `voxels` layer. `VoxelLayer.size` is set
   once per room (small, like 0.25 m); `origin` follows the room's build.
3. Inspector for the voxel layer: edge size, origin, list of fills, each
   editable, delete one fill, clear all.
4. The voxel bucket fills a region of voxel space with a material;
   fills stay rectangular in voxel coordinates. A connected-fill tool can
   select a material region for editing. `fillTerrain` is not carried over.
5. Check: `src/editor/` renders the voxel layer exactly like `buildFacility`
   does (same VolumeMesh call); unit tests for the fill and the flood.

### P2-3 benches-and-doors

Owns `src/editor/bench-*`, `src/editor/door-*`, `tests/editor/`.

1. Bench tool: place a tensile or press bench. Inspector: kind, pos
   (centre of bench top), facing (radians), reach, optional camera
   (pos/target/fov).
2. Bench marker: a small block at bench pos, label sprite, not pickable.
3. Door tool: place a box. Inspector: `requires` (a list of checklist item
   ids as typed text; P7 wires them). The door is a FacilityDoor with
   `requires`; the game already blocks the way when `requires` is not empty.
4. Optionally, the checklist id list in the editor comes from a data file
   (e.g. `data/checklist.json`) that the room role owns later. For P2, a
   free text list is fine; Paul writes the real ids later.
5. Check: a placed press bench renders, is editable, and shows in the
   problems panel (e.g. bench outside the shell = error).

### P2-4 play-in-editor

Owns `src/editor/play.ts`, the play channel in the editor page.

1. Render the Facility with the same `buildFacility` the game uses, inside
   the editor's own Three.js scene. Use a free-fly or the same first-person
   controller as the game.
2. One key (Tab) enters play. The editor hides its own panels and opens the
   game's render; the same loop; a Back button or Esc returns and
   restores the editor.
3. The benches must work: walk up, press E, the camera jumps to the bench,
   the panel docks. The solver must not reboot on close.
4. Local room (`local:<id>`) saves to IndexedDB; the editor passes the
   Level to the game via the URL or a store. The editor can't run a room
   from another browser until it is exported.
5. Check: play the training room from the editor, use a bench, Esc
   returns. Preflight green.

### P2-5 editor-polish

Owns `src/editor/editor.css`, `docs/plan/editor-port.md` deltas, the editor
README.

1. Editor CSS tokens match the game. No external fetch.
2. Keyboard: Tab play, Esc exit, arrows nudge, Ctrl+Z/Ctrl+Y, Delete,
   Ctrl+C/V for copy/paste.
3. Help panel: one-line summary of the panels and keys, same shape as
   DART's. Paul writes the wording.
4. The Maps screen: open recent room, new room, import from file.
5. Check: a room Paul built renders and runs in the browser. Preflight
   green. Screenshots in the handoff.

### P2-6 editor-docs

Owns `docs/plan/editor-port.md` (this file, only to refine), `docs/` new pages.

1. Update this file if the plan changes.
2. The editor page is the only doc needed; the game's own README does not
   change.
3. Check: this file compiles with no em dashes and the P2 builders can act on it.

### Out of scope for P2

- The checklist itself (P7 wires it).
- Equipment other than the benches (press, tensile tester). P3 may add a
  pendulum and hardness.
- Materials editor (PLAN.md section 5).
- Stations and scripts (Paul's content).
- Export UI matching a real web-hosted flow. Paul exports a JSON file and
  commits it to the repo.
