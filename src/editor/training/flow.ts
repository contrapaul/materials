import type { Editor } from "../types";

// The Sequence view (P10, flow role): the room's training as one readable
// flow. Stub from the lead: a plain list of checklist items and their
// stations, in file order, in a panel the top bar's "Sequence" button
// toggles.

export interface FlowView {
  readonly open: boolean;
  toggle(): void;
}

export function createFlowView(editor: Editor, parent: HTMLElement): FlowView {
  const panel = document.createElement("div");
  panel.className = "ed-flow";
  panel.hidden = true;
  Object.assign(panel.style, { position: "fixed", inset: "48px 25% 24px 25%", overflow: "auto", background: "#1d2229", color: "#e8ecf1", padding: "12px", zIndex: "20", borderRadius: "8px" });
  parent.append(panel);
  const draw = () => {
    if (panel.hidden) return;
    panel.replaceChildren();
    for (const item of editor.facility.checklist ?? []) {
      const h = document.createElement("h3");
      h.textContent = `${item.id}: ${item.title}`;
      const p = document.createElement("p");
      p.textContent = item.stations.join(", ");
      panel.append(h, p);
    }
  };
  editor.on("change", draw);
  return {
    get open() { return !panel.hidden; },
    toggle() { panel.hidden = !panel.hidden; draw(); },
  };
}
