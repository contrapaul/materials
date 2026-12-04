import type { BenchKind, ChecklistItem, ClientJob, Facility, Station, VoiceLine } from "../core/types";
import { MEASURES } from "./measures";
import { MATERIALS } from "../sim/materials";
import { dataNeedMet, dataNeedText, selectionDef, selectionValue } from "./selection";
import type { KeyValue, Notebook, NotebookEntry } from "./notebook";

// The intern checklist (PLAN.md section 2): stations pass, items get done,
// doors open, benches unlock, client jobs are offered. Pure: the game feeds
// it runs and answers and shows the events it returns. Progress is kept on
// this device only.

export type TrainingEvent =
  | { type: "line"; line: VoiceLine }
  | { type: "stationPassed"; station: Station }
  | { type: "itemDone"; item: ChecklistItem }
  | { type: "doorOpen"; id: string }
  | { type: "benchUnlocked"; id: string }
  | { type: "jobOffered"; job: ClientJob }
  | { type: "jobResult"; job: ClientJob; pass: boolean; reasons: string[] };

export interface Progress {
  /** Station ids passed. */
  passed: string[];
  /** Station ids whose start line has played. */
  started: string[];
  /** Job id to the last pick submitted and whether it passed. */
  jobs: Record<string, { pick: string; pass: boolean }>;
  inductionDone: boolean;
}

/** The result of an answer, a ranking or a job: whether it passed, plain
 *  reasons when it did not, and what follows. */
export interface Outcome {
  pass: boolean;
  reasons: string[];
  events: TrainingEvent[];
}

const emptyProgress = (): Progress => ({ passed: [], started: [], jobs: {}, inductionDone: false });

/** The plain goal line under a station's [Paul] task, made from its pass
 *  condition. benchKind names the measure's label. */
export function goalText(s: Station, benchKind: BenchKind | undefined): string {
  const label = (id: string) => (benchKind && MEASURES[benchKind].find((m) => m.id === id)?.label.toLowerCase()) || id;
  const p = s.pass;
  const bench = benchKind ? `the ${benchKind} bench` : "this bench";
  if (p.type === "run") {
    const n = p.count ?? 1;
    return `Finish ${n === 1 ? "a run" : `${n} runs`} on ${bench}${p.subject ? ` with ${p.subject}` : ""}.`;
  }
  if (p.type === "answer") return `Measure the ${label(p.measure)} of ${p.subject} and enter it (within ${Math.round(p.tolerance * 100)}%).`;
  return `Rank ${p.subjects.join(", ")} by ${label(p.measure)}, highest first.`;
}

export class Training {
  progress: Progress;
  private readonly key: string;
  private readonly benchKind: Map<string, BenchKind>;

  constructor(
    readonly room: Facility,
    readonly notebook: Notebook,
    private readonly store: KeyValue | null,
    /** Everything open, for play-in-editor testing (?unlock=1). */
    readonly unlockAll = false,
  ) {
    this.key = `materials-lab:progress:${room.meta.id}`;
    this.benchKind = new Map(room.benches.map((b) => [b.id, b.kind]));
    this.progress = emptyProgress();
    try {
      const raw = store?.getItem(this.key);
      if (raw) this.progress = { ...emptyProgress(), ...(JSON.parse(raw) as Partial<Progress>) };
    } catch {
      this.progress = emptyProgress();
    }
  }

  // ------------------------------------------------------------ queries

  line(id: string | undefined): VoiceLine | undefined {
    return id ? this.room.lines?.find((l) => l.id === id) : undefined;
  }

  station(id: string): Station | undefined {
    return this.room.stations?.find((s) => s.id === id);
  }

  itemDone(id: string): boolean {
    const item = this.room.checklist?.find((i) => i.id === id);
    // An id with no item (a typo, or an item not written yet) never counts.
    return !!item && item.stations.every((s) => this.progress.passed.includes(s));
  }

  allDone(ids: string[] | undefined): boolean {
    return this.unlockAll || (ids ?? []).every((id) => this.itemDone(id));
  }

  itemOpen(item: ChecklistItem): boolean {
    return this.allDone(item.requires);
  }

  /** Checklist item ids still needed before the bench can be used; empty
   *  when it can. */
  benchLocked(benchId: string): string[] {
    if (this.unlockAll) return [];
    const b = this.room.benches.find((x) => x.id === benchId);
    return (b?.requires ?? []).filter((id) => !this.itemDone(id));
  }

  doorOpen(id: string): boolean {
    const d = this.room.doors?.find((x) => x.id === id);
    return !!d && this.allDone(d.requires);
  }

  /** Stations open now at a bench (their item is open, not yet passed). */
  stationsAt(benchId: string): Station[] {
    const out: Station[] = [];
    for (const item of this.room.checklist ?? []) {
      if (!this.itemOpen(item)) continue;
      for (const sid of item.stations) {
        const s = this.station(sid);
        if (s && s.bench === benchId && !this.progress.passed.includes(s.id)) out.push(s);
      }
    }
    return out;
  }

  /** Jobs whose requires are done. */
  jobsOffered(): ClientJob[] {
    return (this.room.jobs ?? []).filter((j) => this.allDone(j.requires));
  }

  goal(s: Station): string {
    return goalText(s, this.benchKind.get(s.bench));
  }

  // ------------------------------------------------------------ actions

  /** On load: the induction lines the first time, and every door already
   *  open from earlier progress. */
  start(): TrainingEvent[] {
    const ev: TrainingEvent[] = [];
    if (!this.progress.inductionDone) {
      for (const id of this.room.induction ?? []) {
        const l = this.line(id);
        if (l) ev.push({ type: "line", line: l });
      }
      this.progress.inductionDone = true;
      this.save();
    }
    for (const d of this.room.doors ?? []) if (d.requires.length && this.doorOpen(d.id)) ev.push({ type: "doorOpen", id: d.id });
    return ev;
  }

  /** The player sits down at a bench: start lines for its open stations,
   *  each once. */
  enterBench(benchId: string): TrainingEvent[] {
    const ev: TrainingEvent[] = [];
    for (const s of this.stationsAt(benchId)) {
      if (this.progress.started.includes(s.id)) continue;
      this.progress.started.push(s.id);
      const l = this.line(s.startLine);
      if (l) ev.push({ type: "line", line: l });
    }
    this.save();
    return ev;
  }

  /** A run has finished and is in the notebook: pass any "run" stations it
   *  completes. */
  runFinished(entry: NotebookEntry): TrainingEvent[] {
    const ev: TrainingEvent[] = [];
    for (const s of this.stationsAt(entry.bench)) {
      if (s.pass.type !== "run") continue;
      const subject = s.pass.subject;
      const n = this.notebook.entries.filter((e) => e.bench === s.bench && (!subject || e.subject === subject)).length;
      if (n >= (s.pass.count ?? 1)) ev.push(...this.pass(s));
    }
    return ev;
  }

  answer(stationId: string, value: number): Outcome {
    const s = this.station(stationId);
    if (!s || s.pass.type !== "answer") return { pass: false, reasons: ["not an answer station"], events: [] };
    const p = s.pass;
    const e = this.notebook.latest(p.subject, s.bench);
    const m = e?.measures[p.measure];
    if (m === undefined) return { pass: false, reasons: [`no run of ${p.subject} with that measure yet`], events: [] };
    if (!(Math.abs(value - m) <= p.tolerance * Math.abs(m))) return { pass: false, reasons: ["not close enough to your measurement"], events: [] };
    return { pass: true, reasons: [], events: this.pass(s) };
  }

  /** order: subjects, highest measure first. */
  rank(stationId: string, order: string[]): Outcome {
    const s = this.station(stationId);
    if (!s || s.pass.type !== "rank") return { pass: false, reasons: ["not a ranking station"], events: [] };
    const p = s.pass;
    const values = new Map<string, number>();
    const missing: string[] = [];
    for (const sub of p.subjects) {
      const m = this.notebook.latest(sub, s.bench)?.measures[p.measure];
      if (m === undefined) missing.push(sub);
      else values.set(sub, m);
    }
    if (missing.length) return { pass: false, reasons: missing.map((m) => `no run of ${m} yet`), events: [] };
    const same = order.length === p.subjects.length && p.subjects.every((x) => order.includes(x));
    const sorted = [...p.subjects].sort((a, b) => values.get(b)! - values.get(a)!);
    if (!same || order.some((x, i) => x !== sorted[i])) return { pass: false, reasons: ["not in the right order"], events: [] };
    return { pass: true, reasons: [], events: this.pass(s) };
  }

  /** Submit a pick for a job, backed by notebook entry ids. */
  submitJob(jobId: string, pick: string, evidence: string[]): Outcome {
    const job = this.jobsOffered().find((j) => j.id === jobId);
    if (!job) return { pass: false, reasons: ["that job is not open"], events: [] };
    const reasons: string[] = [];
    if (!job.candidates.includes(pick)) reasons.push(`${pick} is not one of the client's candidates`);
    const entries = this.notebook.entries.filter((e) => evidence.includes(e.id) && e.subject === pick);
    const row = MATERIALS.find((m) => m.name === pick);
    for (const need of job.needs) {
      if ("data" in need) {
        const def = selectionDef(need.data);
        const label = (def?.label ?? need.data).toLowerCase();
        const v = row && def ? selectionValue(row, def.id) : undefined;
        if (v === undefined) { reasons.push(`no data on ${label} for ${pick}`); continue; }
        if (!dataNeedMet(need, v)) reasons.push(`${label} is ${v}, not ${dataNeedText(need)}`);
        continue;
      }
      const label = MEASURES[need.kind].find((m) => m.id === need.measure)?.label ?? need.measure;
      const vals = entries.filter((e) => e.kind === need.kind && e.measures[need.measure] !== undefined).map((e) => e.measures[need.measure]!);
      if (!vals.length) { reasons.push(`no evidence of ${label.toLowerCase()} (${need.kind} bench) for ${pick}`); continue; }
      const ok = vals.some((v) => (need.op === ">=" ? v >= need.value : v <= need.value));
      if (!ok) reasons.push(`${label.toLowerCase()} does not meet ${need.op} ${need.value}`);
    }
    const pass = reasons.length === 0;
    this.progress.jobs[job.id] = { pick, pass };
    this.save();
    const events: TrainingEvent[] = [{ type: "jobResult", job, pass, reasons }];
    const l = this.line(pass ? job.passLine : job.failLine);
    if (l) events.push({ type: "line", line: l });
    return { pass, reasons, events };
  }

  /** P10 play-in-editor: start fresh with every item that `itemId` needs
   *  (its requires, and theirs) already done and the induction heard, so
   *  Paul can try one part of the sequence without playing the rest. */
  startAt(itemId: string) {
    const items = new Map((this.room.checklist ?? []).map((i) => [i.id, i]));
    const done = new Set<string>();
    const visit = (id: string) => {
      for (const r of items.get(id)?.requires ?? []) if (!done.has(r)) { done.add(r); visit(r); }
    };
    visit(itemId);
    this.progress = emptyProgress();
    this.progress.inductionDone = true;
    for (const id of done) for (const s of items.get(id)?.stations ?? []) this.progress.passed.push(s);
    this.save();
  }

  /** Forget all progress (the notebook is kept). */
  reset() {
    this.progress = emptyProgress();
    this.save();
  }

  // ------------------------------------------------------------ internal

  private pass(s: Station): TrainingEvent[] {
    if (this.progress.passed.includes(s.id)) return [];
    const doors = new Set((this.room.doors ?? []).filter((d) => d.requires.length && this.doorOpen(d.id)).map((d) => d.id));
    const benches = new Set(this.room.benches.filter((b) => !this.benchLocked(b.id).length).map((b) => b.id));
    const jobs = new Set(this.jobsOffered().map((j) => j.id));
    const items = new Set((this.room.checklist ?? []).filter((i) => this.itemDone(i.id)).map((i) => i.id));

    this.progress.passed.push(s.id);
    this.save();

    const ev: TrainingEvent[] = [{ type: "stationPassed", station: s }];
    const pl = this.line(s.passLine);
    if (pl) ev.push({ type: "line", line: pl });
    for (const item of this.room.checklist ?? []) {
      if (items.has(item.id) || !this.itemDone(item.id)) continue;
      ev.push({ type: "itemDone", item });
      const l = this.line(item.doneLine);
      if (l) ev.push({ type: "line", line: l });
    }
    for (const d of this.room.doors ?? []) if (d.requires.length && !doors.has(d.id) && this.doorOpen(d.id)) ev.push({ type: "doorOpen", id: d.id });
    for (const b of this.room.benches) if (!benches.has(b.id) && !this.benchLocked(b.id).length) ev.push({ type: "benchUnlocked", id: b.id });
    for (const j of this.jobsOffered()) if (!jobs.has(j.id)) ev.push({ type: "jobOffered", job: j });
    return ev;
  }

  private save() {
    try {
      this.store?.setItem(this.key, JSON.stringify(this.progress));
    } catch {
      // Blocked storage: progress lasts for this visit.
    }
  }
}
