import type { Training, TrainingEvent } from "../training/engine";
import type { NotebookEntry } from "../training/notebook";
import { filterKinds, formatTime, listRows, measureText } from "./rows";
import { renderDetail } from "./detail";
import { renderJobs, type JobState } from "./jobs";
import "./notebook.css";

export interface NotebookView {
  /** True while the notebook (or the job board) is open; the player stands still. */
  readonly open: boolean;
  toggle(): void;
}

/** onEvents: hand submitJob's events back to the game (lines, results). */
export function createNotebookView(training: Training, onEvents: (ev: TrainingEvent[]) => void): NotebookView {
  const notebook = training.notebook;

  const root = document.createElement("div");
  root.className = "nb-root";
  root.hidden = true;
  document.getElementById("hud")!.append(root);

  let open = false;
  let tab: "entries" | "jobs" = "entries";
  let filter = "all";
  let selectedId: string | null = null;
  let pendingClear = false;
  let clearTimer: number | null = null;
  const jobStates = new Map<string, JobState>();

  const closeBtn = document.createElement("button");
  closeBtn.className = "nb-close";
  closeBtn.textContent = "Close";
  closeBtn.addEventListener("click", () => setOpen(false));

  const tabs = document.createElement("div");
  tabs.className = "nb-tabs";
  const entriesTab = document.createElement("button");
  entriesTab.className = "nb-tab";
  entriesTab.textContent = "Notebook";
  const jobsTab = document.createElement("button");
  jobsTab.className = "nb-tab";
  jobsTab.textContent = "Jobs";
  tabs.append(entriesTab, jobsTab);

  const body = document.createElement("div");
  body.className = "nb-body";

  root.append(closeBtn, tabs, body);

  function setOpen(v: boolean) {
    open = v;
    root.hidden = !v;
    document.body.classList.toggle("nb-open", v);
    if (v) render();
  }

  entriesTab.addEventListener("click", () => { tab = "entries"; render(); });
  jobsTab.addEventListener("click", () => { tab = "jobs"; render(); });

  window.addEventListener("keydown", (e) => {
    if (open && e.key === "Escape") { e.stopPropagation(); setOpen(false); }
  });

  notebook.onChange(() => { if (open) render(); });

  function render() {
    entriesTab.classList.toggle("active", tab === "entries");
    jobsTab.classList.toggle("active", tab === "jobs");
    body.replaceChildren();
    if (tab === "entries") renderEntries(); else renderJobsTab();
  }

  function renderEntries() {
    const wrap = document.createElement("div");
    wrap.className = "nb-entries";

    const select = document.createElement("select");
    select.className = "nb-select";
    select.setAttribute("aria-label", "Filter by bench kind");
    const allOpt = document.createElement("option");
    allOpt.value = "all";
    allOpt.textContent = "All benches";
    select.append(allOpt);
    for (const k of filterKinds(notebook.entries)) {
      const opt = document.createElement("option");
      opt.value = k;
      opt.textContent = k;
      select.append(opt);
    }
    select.value = filter;
    select.addEventListener("change", () => { filter = select.value; selectedId = null; render(); });

    const list = document.createElement("div");
    list.className = "nb-list";
    const rows = listRows(notebook.entries, filter);
    if (!rows.length) {
      const empty = document.createElement("div");
      empty.className = "nb-empty";
      empty.textContent = "No runs yet";
      list.append(empty);
    }
    for (const e of rows) {
      const btn = document.createElement("button");
      btn.className = "nb-row" + (e.id === selectedId ? " selected" : "");
      const top = document.createElement("div");
      top.className = "nb-row-top";
      const subj = document.createElement("span");
      subj.className = "nb-row-subject";
      subj.textContent = e.subject;
      const kind = document.createElement("span");
      kind.className = "nb-row-kind";
      kind.textContent = `${e.kind} · ${formatTime(e.time)}`;
      top.append(subj, kind);
      const measures = document.createElement("div");
      measures.className = "nb-row-measures";
      measures.textContent = measureText(e);
      btn.append(top, measures);
      btn.addEventListener("click", () => {
        selectedId = e.id === selectedId ? null : e.id;
        render();
      });
      list.append(btn);
    }

    const clear = document.createElement("button");
    clear.className = "nb-clear";
    clear.textContent = pendingClear ? "Confirm clear all" : "Clear all";
    clear.addEventListener("click", () => {
      if (pendingClear) {
        notebook.clear();
        selectedId = null;
        pendingClear = false;
        if (clearTimer !== null) window.clearTimeout(clearTimer);
        render();
      } else {
        pendingClear = true;
        clear.textContent = "Confirm clear all";
        clearTimer = window.setTimeout(() => { pendingClear = false; if (open) render(); }, 3000);
      }
    });

    wrap.append(select, list);

    const selected = rows.find((e) => e.id === selectedId) ?? null;
    if (selected) wrap.append(renderDetailWithDelete(selected));
    wrap.append(clear);
    body.append(wrap);
  }

  function renderDetailWithDelete(entry: NotebookEntry): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "nb-detail-wrap";
    wrap.append(renderDetail(entry));
    const del = document.createElement("button");
    del.className = "nb-delete";
    del.textContent = "Delete";
    del.addEventListener("click", () => {
      notebook.remove(entry.id);
      selectedId = null;
      render();
    });
    wrap.append(del);
    return wrap;
  }

  function renderJobsTab() {
    body.append(renderJobs(training, jobStates, (jobId, pick, evidence) => {
      const outcome = training.submitJob(jobId, pick, evidence);
      const st = jobStates.get(jobId);
      if (st) st.reasons = outcome.reasons;
      onEvents(outcome.events);
      // Events may pass stations and jobs; re-render after events.
      setTimeout(() => { if (open) render(); }, 0);
    }));
  }

  const view: NotebookView = {
    get open() { return open; },
    toggle() { setOpen(!open); },
  };
  return view;
}
