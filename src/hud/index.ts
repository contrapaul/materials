import type { Training, TrainingEvent } from "../training/engine";

// P7 stub: the hud role builds the checklist panel, station cards,
// subtitles, toasts and job board here (docs/plan/P7.md).

export interface Hud {
  /** Show what the training engine reported. */
  events(ev: TrainingEvent[]): void;
  /** The player sat down at a bench (null: stood up). */
  bench(benchId: string | null): void;
  /** True while the hud wants the pointer (a card or the board is open). */
  readonly busy: boolean;
}

export function createHud(_training: Training): Hud {
  return {
    events(ev) {
      for (const e of ev) console.info("training", e.type, e.type === "line" ? e.line.id : "");
    },
    bench() {},
    busy: false,
  };
}
