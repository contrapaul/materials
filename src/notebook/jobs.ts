import type { Training } from "../training/engine";
import { needsText, evidenceFor, formatTime } from "./rows";
import { materialByName } from "../sim/materials";
import { dataNeedMark } from "./data";

// The job board: open jobs, candidate pick, evidence ticks, submit.

export interface JobState {
  pick: string;
  evidence: Set<string>;
  reasons: string[];
}

export function freshJobState(pick: string): JobState {
  return { pick, evidence: new Set(), reasons: [] };
}

export function renderJobs(
  training: Training,
  states: Map<string, JobState>,
  onSubmit: (jobId: string, pick: string, evidence: string[]) => void,
): HTMLElement {
  const box = document.createElement("div");
  box.className = "nb-jobs";
  const jobs = training.jobsOffered() ?? [];
  if (!jobs.length) {
    const empty = document.createElement("div");
    empty.className = "nb-empty";
    empty.textContent = "[Paul]";
    box.append(empty);
    return box;
  }
  for (const job of jobs) {
    let st = states.get(job.id);
    if (!st) {
      st = freshJobState(job.candidates[0] ?? "");
      states.set(job.id, st);
    }
    box.append(renderJob(training, job, st, onSubmit));
  }
  return box;
}

function renderJob(
  training: Training,
  job: ReturnType<Training["jobsOffered"]>[number],
  st: JobState,
  onSubmit: (jobId: string, pick: string, evidence: string[]) => void,
): HTMLElement {
  const nb = training.notebook;
  const pass = training.progress.jobs[job.id];
  const container = document.createElement("div");
  container.className = "nb-job";

  const title = document.createElement("div");
  title.className = "nb-job-title";
  title.textContent = job.title;
  container.append(title);
  const brief = document.createElement("div");
  brief.className = "nb-job-brief";
  brief.textContent = job.brief;
  container.append(brief);

  const needs = document.createElement("ul");
  needs.className = "nb-job-needs";
  const drawNeeds = () => {
    needs.replaceChildren();
    const row = (() => { try { return materialByName(pickSel.value); } catch { return undefined; } })();
    for (const need of job.needs) {
      const li = document.createElement("li");
      li.textContent = needsText(need);
      if ("data" in need) {
        const mark = document.createElement("span");
        mark.className = "nb-need-mark";
        const m = dataNeedMark(need, row);
        mark.classList.add(m.met ? "met" : "unmet");
        mark.textContent = ` ${m.met ? "✓" : "✗"} ${m.valueText}`;
        li.append(mark);
      }
      needs.append(li);
    }
  };
  container.append(needs);

  const row = document.createElement("div");
  row.className = "nb-job-row";
  const pickLabel = document.createElement("label");
  pickLabel.className = "nb-job-label";
  pickLabel.textContent = "Candidate";
  const pickSel = document.createElement("select");
  pickSel.className = "nb-select";
  pickSel.setAttribute("aria-label", "Candidate");
  for (const c of job.candidates) {
    const opt = document.createElement("option");
    opt.value = c;
    opt.textContent = c;
    pickSel.append(opt);
  }
  pickSel.value = st.pick;
  row.append(pickLabel, pickSel);
  container.append(row);

  const evidenceBox = document.createElement("div");
  evidenceBox.className = "nb-job-evidence";
  container.append(evidenceBox);

  const reasons = document.createElement("div");
  reasons.className = "nb-reasons";
  reasons.textContent = st.reasons.join("; ");

  const submit = document.createElement("button");
  submit.className = "nb-button";
  submit.textContent = "Submit";
  container.append(reasons, submit);

  function drawEvidence() {
    evidenceBox.replaceChildren();
    const list = evidenceFor(nb.entries, pickSel.value, job.needs);
    const label = document.createElement("div");
    label.className = "nb-job-label";
    label.textContent = "Evidence";
    evidenceBox.append(label);
    if (!list.length) {
      const none = document.createElement("div");
      none.className = "nb-empty";
      none.textContent = "[Paul]";
      evidenceBox.append(none);
      return;
    }
    for (const e of list) {
      const rowEl = document.createElement("label");
      rowEl.className = "nb-evidence-row";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = st.evidence.has(e.id);
      cb.addEventListener("change", () => {
        if (cb.checked) st.evidence.add(e.id); else st.evidence.delete(e.id);
      });
      const text = document.createElement("span");
      text.textContent = `${e.kind} · ${formatTime(e.time)}`;
      rowEl.append(cb, text);
      evidenceBox.append(rowEl);
    }
  }

  pickSel.addEventListener("change", () => {
    st.pick = pickSel.value;
    st.evidence = new Set([...st.evidence].filter((id) => evidenceFor(nb.entries, st.pick, job.needs).some((e) => e.id === id)));
    st.reasons = [];
    reasons.textContent = "";
    drawEvidence();
    drawNeeds();
  });

  submit.addEventListener("click", () => {
    onSubmit(job.id, pickSel.value, [...st.evidence]);
  });

  if (pass) {
    const done = document.createElement("div");
    done.className = "nb-job-done" + (pass.pass ? " pass" : " fail");
    done.textContent = pass.pass ? `Passed · ${pass.pick}` : `Failed · ${pass.pick}`;
    container.append(done);
    submit.hidden = pass.pass; // a failed job can be tried again
  }

  drawEvidence();
  drawNeeds();
  return container;
}
