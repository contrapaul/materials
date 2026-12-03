import type { Training, TrainingEvent } from "../training/engine";

// P7 stub: the notebook role builds the notebook view and the job board
// here (docs/plan/P7.md).

export interface NotebookView {
  /** True while the notebook (or the job board) is open; the player stands still. */
  readonly open: boolean;
  toggle(): void;
}

/** onEvents: hand what submitJob returns back to the game (lines, results). */
export function createNotebookView(_training: Training, _onEvents: (ev: TrainingEvent[]) => void): NotebookView {
  return { open: false, toggle() {} };
}
