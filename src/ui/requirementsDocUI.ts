import { DOC_TEXT_FIELDS, PRIORITIES } from "../data/requirementsDoc";
import { formatScenarioDate } from "../data/projectState";
import {
  buildRequirementRows,
  buildScheduleFromStore,
  emptyRequirementsDoc,
  validateRequirementsDoc,
  type Schedule,
} from "../game/requirementsDoc";
import type { GameStore, RequirementsDocRecord } from "../state/gameStore";

/** 「今回の扱い」が後回し・しない、のときの言い方 */
const LATER = /後回し|今回はしない/;

/**
 * 成果物：要件定義書の画面。要件一覧とスケジュール（ガントチャート）は判断の内容から作り、
 * プレーヤーは目的・利用者・優先度・根拠・リスクを書く。書きかけは自動で保存する。
 */
export class RequirementsDocUI {
  private readonly root: HTMLElement;
  private readonly purposeEl: HTMLTextAreaElement;
  private readonly usersEl: HTMLInputElement;
  private readonly risksEl: HTMLTextAreaElement;
  private readonly tbody: HTMLElement;
  private readonly ganttEl: HTMLElement;
  private readonly errorEl: HTMLElement;
  private readonly store: GameStore;
  private doc: RequirementsDocRecord = emptyRequirementsDoc();
  private onSubmit: ((doc: RequirementsDocRecord) => void) | null = null;

  constructor(store: GameStore) {
    this.store = store;
    this.root = document.getElementById("reqdoc")!;
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(sel)!;
    this.purposeEl = q(".reqdoc-purpose");
    this.usersEl = q(".reqdoc-users");
    this.risksEl = q(".reqdoc-risks");
    this.tbody = q(".reqdoc-table tbody");
    this.ganttEl = q(".reqdoc-gantt");
    this.errorEl = q(".reqdoc-error");
    q(".reqdoc-purpose-label").textContent = DOC_TEXT_FIELDS.purpose.label;
    q(".reqdoc-users-label").textContent = DOC_TEXT_FIELDS.users.label;
    q(".reqdoc-risks-label").textContent = DOC_TEXT_FIELDS.risks.label;
    this.purposeEl.placeholder = DOC_TEXT_FIELDS.purpose.placeholder;
    this.usersEl.placeholder = DOC_TEXT_FIELDS.users.placeholder;
    this.risksEl.placeholder = DOC_TEXT_FIELDS.risks.placeholder;
    for (const [el, key] of [
      [this.purposeEl, "purpose"],
      [this.usersEl, "users"],
      [this.risksEl, "risks"],
    ] as const) {
      el.addEventListener("input", () => {
        this.doc[key] = el.value;
        this.saveDraft();
      });
    }
    q(".reqdoc-cancel").addEventListener("click", () => this.close());
    q(".reqdoc-submit").addEventListener("click", () => this.submit());
  }

  get isOpen(): boolean {
    return !this.root.classList.contains("hidden");
  }

  open(onSubmit: (doc: RequirementsDocRecord) => void) {
    this.onSubmit = onSubmit;
    const saved = this.store.getRequirementsDoc();
    this.doc = saved ? structuredClone({ ...saved }) : emptyRequirementsDoc();
    this.purposeEl.value = this.doc.purpose;
    this.usersEl.value = this.doc.users;
    this.risksEl.value = this.doc.risks;
    this.errorEl.textContent = "";
    this.renderTable();
    renderGantt(this.ganttEl, buildScheduleFromStore(this.store));
    this.root.classList.remove("hidden");
    this.purposeEl.focus();
  }

  close() {
    this.root.classList.add("hidden");
    this.onSubmit = null;
  }

  private saveDraft() {
    this.store.saveRequirementsDraft(this.doc);
  }

  private renderTable() {
    const rows = buildRequirementRows(this.store).map((row) => {
      const tr = document.createElement("tr");
      const label = document.createElement("td");
      label.textContent = row.label;
      const status = document.createElement("td");
      status.textContent = row.status;
      if (LATER.test(row.status)) status.className = "later";

      const priority = document.createElement("select");
      priority.append(new Option("選ぶ", ""), ...PRIORITIES.map((p) => new Option(p, p)));
      priority.value = this.doc.priorities[row.id] ?? "";
      priority.addEventListener("change", () => {
        this.doc.priorities[row.id] = priority.value;
        this.saveDraft();
      });
      const note = document.createElement("input");
      note.type = "text";
      note.maxLength = 200;
      note.value = this.doc.notes[row.id] ?? "";
      note.addEventListener("input", () => {
        this.doc.notes[row.id] = note.value;
        this.saveDraft();
      });
      const pCell = document.createElement("td");
      pCell.append(priority);
      const nCell = document.createElement("td");
      nCell.append(note);
      tr.append(label, status, pCell, nCell);
      return tr;
    });
    this.tbody.replaceChildren(...rows);
  }

  private submit() {
    if (!this.onSubmit) return;
    const error = validateRequirementsDoc(this.doc);
    if (error) {
      this.errorEl.textContent = error;
      return;
    }
    const onSubmit = this.onSubmit;
    const doc = structuredClone(this.doc);
    this.close();
    onSubmit(doc);
  }
}

/** ガントチャート：作業を横棒で並べ、今日と運用開始日に線を引く */
export function renderGantt(el: HTMLElement, schedule: Schedule) {
  const span = Math.max(schedule.end, schedule.launch) + 7;
  const pct = (day: number) => `${(day / span) * 100}%`;

  const row = (labelText: string, track: HTMLElement[], className = "gantt-row") => {
    const r = document.createElement("div");
    r.className = className;
    const label = document.createElement("div");
    label.className = "gantt-label";
    label.textContent = labelText;
    const t = document.createElement("div");
    t.className = "gantt-track";
    t.append(...track);
    r.append(label, t);
    return r;
  };

  const bars = schedule.tasks.map((task) => {
    const bar = document.createElement("div");
    const over = task.start + task.days > schedule.launch;
    bar.className = `gantt-bar${task.label.startsWith("テスト") ? " test" : ""}${over ? " over" : ""}`;
    bar.style.left = pct(task.start);
    bar.style.width = pct(task.days);
    bar.title = `${task.label}：${formatScenarioDate(task.start)}〜${formatScenarioDate(task.start + task.days)}（${task.days}日）`;
    return row(task.label, [bar]);
  });

  // 月の始まりに目盛り
  const ticks: HTMLElement[] = [];
  for (let d = 0; d <= span; d++) {
    const label = formatScenarioDate(d);
    if (!label.endsWith("月1日")) continue;
    const tick = document.createElement("span");
    tick.className = "gantt-tick";
    tick.style.left = pct(d);
    tick.textContent = label.replace("1日", "");
    ticks.push(tick);
  }

  const overlay = document.createElement("div");
  overlay.className = "gantt-overlay";
  // 線は、上の余白の行と作業の行にだけ引く（目盛り・まとめの文には重ねない）
  overlay.style.height = `${(schedule.tasks.length + 1) * 22}px`;
  for (const [day, cls, text] of [
    [schedule.today, "today", `今日 ${formatScenarioDate(schedule.today)}`],
    [schedule.launch, "launch", `運用開始 ${formatScenarioDate(schedule.launch)}`],
  ] as const) {
    const line = document.createElement("div");
    line.className = `gantt-line ${cls}`;
    line.style.left = pct(day);
    const span = document.createElement("span");
    span.textContent = text;
    line.append(span);
    overlay.append(line);
  }

  const lack = schedule.end - schedule.launch;
  const summary = document.createElement("p");
  summary.className = lack > 0 ? "gantt-summary over" : "gantt-summary";
  summary.textContent =
    `${formatScenarioDate(schedule.end)}に終わる見込み（運用開始${lack > 0 ? `に${lack}日足りない` : `まで余裕${-lack}日`}）`;

  el.replaceChildren(row("", [], "gantt-row gantt-spacer"), ...bars, row("", ticks, "gantt-row gantt-axis"), overlay, summary);
}
