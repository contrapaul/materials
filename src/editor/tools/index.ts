import type { Prim } from "../../core/types";
import type { Tool } from "../types";

// P2 skeleton stub, owned by the place role: one tool that drops a 1 m box
// where you click. Benches, lights, doors, cylinders and moving the start
// are the place role's task.

export function placeTools(): Tool[] {
  return [
    {
      id: "place-box",
      label: "Box",
      hint: "Click a surface to place a box.",
      onPick(hit, editor) {
        const n = hit.normal;
        const prim: Prim = {
          id: editor.doc.nextId("prim"),
          shape: "box",
          pos: [hit.point.x + n.x * 0.5, hit.point.y + n.y * 0.5, hit.point.z + n.z * 0.5],
          size: [1, 1, 1],
          colour: "#c9ccd0",
          behaviour: "solid",
        };
        editor.select([editor.doc.add("prim", prim)]);
      },
    },
  ];
}
