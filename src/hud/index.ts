import type { Training, TrainingEvent } from "../training/engine";
import type { Station, VoiceLine } from "../core/types";
import { checklistRows, rankStart, type ChecklistRow } from "./checklist";
import { SubtitleQueue, subtitleMs } from "./subtitles";
import "./hud.css";

export interface Hud {
  /** Show what the training engine reported. */
  events(ev: TrainingEvent[]): void;
  /** The player sat down at a bench (null: stood up). */
  bench(benchId: string | null): void;
  /** True while the hud wants the pointer (a card or the board is open). */
  readonly busy: boolean;
}

const MAX_TOASTS = 3;
const TOAST_MS = 4000;

function toastText(ev: TrainingEvent): string | null {
  switch (ev.type) {
    case "stationPassed": return "Passed";
    case "itemDone": return ev.item.title;
    case "doorOpen": return "Door open";
    case "benchUnlocked": return `${benchKindOf(ev.id)} unlocked`;
    case "jobOffered": return `New job: ${ev.job.title}`;
    case "jobResult": return ev.pass ? "Job passed" : "Job failed";
    default: return null;
  }
}

// Bench kind for a benchUnlocked toast; the hud only has the training,
// so look the kind up on the room. Filled by createHud.
let currentRoom: { benches: { id: string; kind: string }[] } | null = null;
function benchKindOf(id: string): string {
  return currentRoom?.benches.find((b) => b.id === id)?.kind ?? "Bench";
}

/** onEvents: hand what a station card's answer or ranking returns back to
 *  the game, which opens doors and passes them on to events(). */
export function createHud(training: Training, onEvents?: (ev: TrainingEvent[]) => void): Hud {
  currentRoom = training.room;
  const root = document.createElement("div");
  root.className = "hud-ui";
  document.getElementById("hud")!.append(root);

  // -------------------------------------------------------- checklist
  const checklistBox = document.createElement("div");
  checklistBox.className = "hud-checklist";
  const checklistToggle = document.createElement("button");
  checklistToggle.className = "hud-toggle";
  checklistToggle.textContent = "Checklist";
  const checklistBody = document.createElement("div");
  checklistBody.className = "hud-checklist-body";
  checklistBox.append(checklistToggle, checklistBody);
  root.append(checklistBox);

  const startOpen = window.innerWidth >= 640;
  checklistBody.hidden = !startOpen;
  checklistToggle.addEventListener("click", () => {
    checklistBody.hidden = !checklistBody.hidden;
  });

  function renderChecklist() {
    const rows: ChecklistRow[] = checklistRows(training);
    checklistBody.replaceChildren();
    for (const row of rows) {
      const el = document.createElement("div");
      el.className = "hud-checklist-item" + (row.locked ? " locked" : "") + (row.done ? " done" : "");
      const title = document.createElement("div");
      title.className = "hud-checklist-title";
      title.textContent = `${row.done ? "\u2713 " : ""}${row.title}`;
      el.append(title);
      if (row.locked) {
        const lock = document.createElement("div");
        lock.className = "hud-checklist-lock";
        lock.textContent = "Locked";
        el.append(lock);
      } else if (row.open && !row.done) {
        const stationList = document.createElement("ul");
        stationList.className = "hud-checklist-stations";
        for (const s of row.stations) {
          const li = document.createElement("li");
          li.textContent = `${s.benchKind ?? "?"} ${s.passed ? "\u2713" : ""}`;
          stationList.append(li);
        }
        el.append(stationList);
      }
      checklistBody.append(el);
    }
  }

  // -------------------------------------------------------- station card
  const card = document.createElement("div");
  card.className = "hud-card";
  card.hidden = true;
  root.append(card);
  let cardBenchId: string | null = null;

  function renderCard() {
    card.replaceChildren();
    if (!cardBenchId) { card.hidden = true; return; }
    const stations = training.stationsAt(cardBenchId);
    if (!stations.length) { card.hidden = true; return; }
    card.hidden = false;
    for (const station of stations) {
      const block = document.createElement("div");
      block.className = "hud-card-station";
      const task = document.createElement("div");
      task.className = "hud-card-task";
      task.textContent = station.task;
      const goal = document.createElement("div");
      goal.className = "hud-card-goal";
      goal.textContent = training.goal(station);
      block.append(task, goal);
      if (station.pass.type === "answer") block.append(answerRow(station));
      else if (station.pass.type === "rank") block.append(rankRow(station));
      card.append(block);
    }
  }

  function answerRow(station: Station): HTMLElement {
    const p = station.pass;
    if (p.type !== "answer") return document.createElement("div");
    const row = document.createElement("div");
    row.className = "hud-card-row";
    const input = document.createElement("input");
    input.type = "number";
    input.className = "hud-card-input";
    input.placeholder = "value";
    input.addEventListener("keydown", (e) => e.stopPropagation());
    const check = document.createElement("button");
    check.className = "hud-card-button";
    check.textContent = "Check";
    const reasons = document.createElement("div");
    reasons.className = "hud-card-reasons";
    const submit = () => {
      const v = Number(input.value);
      if (!input.value || Number.isNaN(v)) { reasons.textContent = "Enter a number"; return; }
      const outcome = training.answer(station.id, v);
      if (outcome.pass) {
        (onEvents ?? events)(outcome.events);
        renderCard();
      } else {
        reasons.textContent = outcome.reasons.join("; ");
      }
    };
    check.addEventListener("click", submit);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
    row.append(input, check);
    const wrap = document.createElement("div");
    wrap.className = "hud-card-answer";
    wrap.append(row, reasons);
    return wrap;
  }

  function rankRow(station: Station): HTMLElement {
    const p = station.pass;
    if (p.type !== "rank") return document.createElement("div");
    const order = rankStart(p.subjects);
    const list = document.createElement("ol");
    list.className = "hud-card-rank";
    const reasons = document.createElement("div");
    reasons.className = "hud-card-reasons";
    const check = document.createElement("button");
    check.className = "hud-card-button";
    check.textContent = "Check";

    function draw() {
      list.replaceChildren();
      order.forEach((sub, i) => {
        const li = document.createElement("li");
        li.className = "hud-card-rank-row";
        const name = document.createElement("span");
        name.textContent = sub;
        const up = document.createElement("button");
        up.className = "hud-card-move";
        up.textContent = "\u2191";
        up.disabled = i === 0;
        up.addEventListener("click", () => { [order[i - 1], order[i]] = [order[i]!, order[i - 1]!]; draw(); });
        const down = document.createElement("button");
        down.className = "hud-card-move";
        down.textContent = "\u2193";
        down.disabled = i === order.length - 1;
        down.addEventListener("click", () => { [order[i + 1], order[i]] = [order[i]!, order[i + 1]!]; draw(); });
        li.append(name, up, down);
        list.append(li);
      });
    }
    draw();
    check.addEventListener("click", () => {
      const outcome = training.rank(station.id, [...order]);
      if (outcome.pass) {
        (onEvents ?? events)(outcome.events);
        renderCard();
      } else {
        reasons.textContent = outcome.reasons.join("; ");
      }
    });
    const wrap = document.createElement("div");
    wrap.className = "hud-card-rank-wrap";
    wrap.append(list, check, reasons);
    return wrap;
  }

  // -------------------------------------------------------- subtitles
  const subtitleBox = document.createElement("div");
  subtitleBox.className = "hud-subtitle";
  subtitleBox.hidden = true;
  const subtitleSpeaker = document.createElement("span");
  subtitleSpeaker.className = "hud-subtitle-speaker";
  const subtitleText = document.createElement("span");
  subtitleSpeaker.hidden = true;
  const subtitleSkip = document.createElement("button");
  subtitleSkip.className = "hud-subtitle-skip";
  subtitleSkip.textContent = "Skip";
  subtitleBox.append(subtitleSpeaker, subtitleText, subtitleSkip);
  root.append(subtitleBox);

  const subtitles = new SubtitleQueue();
  let subtitleTimer: number | null = null;
  let audioEl: HTMLAudioElement | null = null;

  function subtitleDone() {
    if (subtitleTimer !== null) { window.clearTimeout(subtitleTimer); subtitleTimer = null; }
    if (audioEl) { audioEl.pause(); audioEl = null; }
    subtitleBox.hidden = true;
    const next = subtitles.next();
    if (next) showSubtitle(next);
  }

  function showSubtitle(line: VoiceLine) {
    subtitleBox.hidden = false;
    subtitleText.textContent = line.text;
    if (line.speaker) { subtitleSpeaker.hidden = false; subtitleSpeaker.textContent = line.speaker + ": "; }
    else subtitleSpeaker.hidden = true;
    if (line.audio) {
      const audio = new Audio("/audio/" + line.audio);
      audioEl = audio;
      audio.addEventListener("ended", () => subtitleDone());
      audio.addEventListener("error", () => { audioEl = null; subtitleTimer = window.setTimeout(subtitleDone, subtitleMs(line)); });
      audio.play().catch(() => { audioEl = null; subtitleTimer = window.setTimeout(subtitleDone, subtitleMs(line)); });
    } else {
      subtitleTimer = window.setTimeout(subtitleDone, subtitleMs(line));
    }
  }

  subtitleSkip.addEventListener("click", () => subtitleDone());

  // -------------------------------------------------------- toasts
  const toastBox = document.createElement("div");
  toastBox.className = "hud-toasts";
  root.append(toastBox);

  function toast(text: string) {
    const el = document.createElement("div");
    el.className = "hud-toast";
    el.textContent = text;
    toastBox.append(el);
    while (toastBox.children.length > MAX_TOASTS) toastBox.firstElementChild?.remove();
    window.setTimeout(() => el.remove(), TOAST_MS);
  }

  // -------------------------------------------------------- events
  function events(ev: TrainingEvent[]) {
    renderChecklist();
    for (const e of ev) {
      if (e.type === "line") {
        subtitles.enqueue(e.line);
        if (!subtitles.currentLine()) showSubtitle(subtitles.next()!);
      } else {
        const text = toastText(e);
        if (text) toast(text);
      }
    }
    renderCard();
  }

  const hud: Hud = {
    events(ev) { events(ev); },
    bench(benchId: string | null) {
      cardBenchId = benchId;
      renderCard();
    },
    get busy() { return !card.hidden; },
  };
  renderChecklist();
  return hud;
}
