import type { Training } from "../training/engine";

// P7 stub: the notebook role builds the notebook view here (docs/plan/P7.md).

export interface NotebookView {
  readonly open: boolean;
  toggle(): void;
}

export function createNotebookView(_training: Training): NotebookView {
  return { open: false, toggle() {} };
}
