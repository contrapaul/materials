import type { BenchKind } from "../core/types";
import type { Sample } from "../sim/experiments";

// The lab notebook: one entry per finished run, kept on this device only
// (PLAN.md section 2: no export, accounts or class tracking). Pure apart
// from the storage it is given.

/** A finished run, as the bench reports it. */
export interface FinishedRun {
  bench: string;
  kind: BenchKind;
  /** What was tested: a material name, or the foundation, lay-up or fluid. */
  subject: string;
  /** The run's settings as plain label/value pairs ("Size": "8 x 8 x 48"). */
  options: Record<string, string>;
  measures: Record<string, number>;
  samples: Sample[];
  units: { x: string; y: string };
}

export interface NotebookEntry extends FinishedRun {
  id: string;
  /** Date.now() when the run finished. */
  time: number;
}

/** Most entries kept; the oldest go first. */
export const MAX_ENTRIES = 200;
/** Most graph points kept per entry. */
export const MAX_POINTS = 150;

/** Every nth sample so at most max remain, always keeping the last. */
export function downsample(samples: readonly Sample[], max = MAX_POINTS): Sample[] {
  if (samples.length <= max) return samples.map((s) => ({ strain: s.strain, stress: s.stress }));
  const out: Sample[] = [];
  const step = (samples.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) {
    const s = samples[Math.round(i * step)]!;
    out.push({ strain: s.strain, stress: s.stress });
  }
  return out;
}

/** Where the notebook lives: localStorage in the game, a Map in tests. */
export interface KeyValue {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const KEY = "materials-lab:notebook";

export class Notebook {
  entries: NotebookEntry[] = [];
  private listeners: ((entries: NotebookEntry[]) => void)[] = [];
  private seq = 0;

  constructor(private store: KeyValue | null) {
    try {
      const raw = store?.getItem(KEY);
      if (raw) this.entries = JSON.parse(raw) as NotebookEntry[];
    } catch {
      this.entries = [];
    }
  }

  add(run: FinishedRun, now = Date.now()): NotebookEntry {
    const entry: NotebookEntry = { ...run, samples: downsample(run.samples), id: `${now}-${this.seq++}`, time: now };
    this.entries.push(entry);
    if (this.entries.length > MAX_ENTRIES) this.entries.splice(0, this.entries.length - MAX_ENTRIES);
    this.save();
    return entry;
  }

  remove(id: string) {
    this.entries = this.entries.filter((e) => e.id !== id);
    this.save();
  }

  clear() {
    this.entries = [];
    this.save();
  }

  /** The newest entry of this subject at this bench, or of this kind when
   *  bench is null. */
  latest(subject: string, bench: string | null, kind?: BenchKind): NotebookEntry | null {
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const e = this.entries[i]!;
      if (e.subject === subject && (bench === null || e.bench === bench) && (!kind || e.kind === kind)) return e;
    }
    return null;
  }

  onChange(fn: (entries: NotebookEntry[]) => void) {
    this.listeners.push(fn);
  }

  private save() {
    try {
      this.store?.setItem(KEY, JSON.stringify(this.entries));
    } catch {
      // Full or blocked storage: the notebook still works for this visit.
    }
    for (const fn of this.listeners) fn(this.entries);
  }
}
