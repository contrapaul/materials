place: the Tool contract (src/editor/types.ts) gives a tool only `hit` and
`editor`, never the camera position. The card asks bench facing to point from
the bench toward the camera. I face the bench toward the side the click
normal points to, and fall back to facing 0 for floor clicks, which is not
exactly "toward the camera". Asking the lead to pass the camera position in
PickHit (or another way for tools to see it) would let benches face the
camera exactly.
