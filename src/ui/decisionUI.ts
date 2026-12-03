import { checkReason } from "../game/reasonCheck";
import { DIFFICULTIES } from "../data/difficulty";
import {
  estimateDecision,
  type DecisionChoices,
  type DecisionDefinition,
  type DecisionOption,
} from "../data/decisions";
import { BUDGET_MAN_YEN, daysLeftToLaunch, formatScenarioDate, DAYS_TO_LAUNCH } from "../data/projectState";
import type { GameStore } from "../state/gameStore";

type SubmitHandler = (choices: DecisionChoices, reason: string) => void;

/** 「+50万円・14日」の形（費用も日数も増えないときは「追加なし」） */
function formatOptionCost(o: DecisionOption): string {
  if (o.launchDelayDays) return `開始まで＋${o.launchDelayDays}日`;
  if (o.calendarDays) return `確認に${o.calendarDays}日`;
  if (!o.cost && !o.days) return "追加なし";
  return `＋${o.cost}万円・${o.days}日`;
}

/**
 * 判断の画面。選択肢を選び（分岐はここで固定する）、理由を自由に書く。
 * 見込み（費用・日数）をどこまで見せるかは難易度で変える。
 */
export class DecisionUI {
  private readonly root: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly leadEl: HTMLElement;
  private readonly fixedEl: HTMLElement;
  private readonly questionsEl: HTMLElement;
  private readonly previewEl: HTMLElement;
  private readonly reasonEl: HTMLTextAreaElement;
  private readonly errorEl: HTMLElement;

  private readonly store: GameStore;
  private def: DecisionDefinition | null = null;
  private choices: DecisionChoices = {};
  private onSubmit: SubmitHandler | null = null;

  constructor(store: GameStore) {
    this.store = store;
    this.root = document.getElementById("decision")!;
    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(sel)!;
    this.titleEl = q(".decision-title");
    this.leadEl = q(".decision-lead");
    this.fixedEl = q(".decision-fixed");
    this.questionsEl = q(".decision-questions");
    this.previewEl = q(".decision-preview");
    this.reasonEl = q<HTMLTextAreaElement>(".decision-reason");
    this.errorEl = q(".decision-error");
    q(".decision-cancel").addEventListener("click", () => this.close());
    q(".decision-submit").addEventListener("click", () => this.submit());
  }

  get isOpen(): boolean {
    return !this.root.classList.contains("hidden");
  }

  open(def: DecisionDefinition, onSubmit: SubmitHandler) {
    this.def = def;
    this.onSubmit = onSubmit;
    this.choices = {};
    const preview = DIFFICULTIES[this.store.getSettings().difficulty].decisionPreview;

    this.titleEl.textContent = `🧭 ${def.title}`;
    this.leadEl.textContent = def.lead;
    this.fixedEl.classList.toggle("hidden", def.fixed.length === 0);
    this.fixedEl.textContent =
      "必ず入るもの：" +
      def.fixed
        .map((f) => (preview === "detail" ? `${f.label}（${f.cost ? `${f.cost}万円・` : ""}${f.days}日）` : f.label))
        .join("、");

    this.questionsEl.replaceChildren(
      ...def.questions.map((question) => {
        const fieldset = document.createElement("fieldset");
        const legend = document.createElement("legend");
        legend.textContent = question.label;
        fieldset.append(legend);
        for (const option of question.options) {
          const label = document.createElement("label");
          const input = document.createElement("input");
          input.type = "radio";
          input.name = `decision-${question.id}`;
          input.value = option.id;
          input.addEventListener("change", () => {
            this.choices[question.id] = option.id;
            this.errorEl.textContent = "";
            this.renderPreview();
          });
          const text = document.createElement("span");
          text.textContent = option.label;
          label.append(input, text);
          if (preview === "detail") {
            const cost = document.createElement("small");
            cost.textContent = formatOptionCost(option);
            label.append(cost);
          }
          fieldset.append(label);
        }
        return fieldset;
      }),
    );

    this.reasonEl.value = "";
    this.errorEl.textContent = "";
    this.renderPreview();
    this.root.classList.remove("hidden");
  }

  close() {
    this.root.classList.add("hidden");
    const active = document.activeElement;
    if (active instanceof HTMLElement && this.root.contains(active)) active.blur();
    this.def = null;
    this.onSubmit = null;
  }

  /** 選んだ内容での見込み（難易度によっては見せない） */
  private renderPreview() {
    const def = this.def;
    if (!def) return;
    const preview = DIFFICULTIES[this.store.getSettings().difficulty].decisionPreview;
    this.previewEl.classList.remove("over");
    if (preview === "none") {
      this.previewEl.textContent =
        def.additive
          ? "この難易度では見込みは表示されません。画面左上の見込みと、業務ノートの記録をもとに考えましょう。"
          : "この難易度では見込みは表示されません。業務ノートに記録した田中さんの概算をもとに考えましょう。";
      return;
    }
    const estimate = estimateDecision(def, this.choices);
    if (!estimate) {
      this.previewEl.textContent = "すべての項目を選ぶと、この案の見込みが表示されます。";
      return;
    }
    const state = this.store.getProjectState();
    const daysLeft = daysLeftToLaunch(state) + estimate.launchDelayDays - estimate.calendarDays;
    const launch = formatScenarioDate(DAYS_TO_LAUNCH + state.launchDelayDays + estimate.launchDelayDays);
    // 判断1の案に足す判断では、合計で示す
    const cost = (def.additive ? (state.budgetEstimate ?? 0) : 0) + estimate.cost;
    const days = (def.additive ? (state.plannedWorkDays ?? 0) : 0) + estimate.days;
    const over = cost > BUDGET_MAN_YEN || days > daysLeft;
    this.previewEl.classList.toggle("over", over);
    const label = def.additive ? "判断1の案と合わせた見込み" : "この案の見込み";
    this.previewEl.textContent = `${label}：${cost}万円・${days}日 ／ 予算${BUDGET_MAN_YEN}万円・${launch}の運用開始まで残り${daysLeft}日`;
  }

  private submit() {
    const def = this.def;
    if (!def || !this.onSubmit) return;
    const missing = def.questions.filter((q) => !this.choices[q.id]);
    if (missing.length > 0) {
      this.errorEl.textContent = `「${missing[0].label}」を選んでください`;
      return;
    }
    const reason = this.reasonEl.value.trim();
    const check = checkReason(reason, def.minReasonLength);
    if (!check.ok) {
      this.errorEl.textContent = check.message ?? "";
      this.reasonEl.focus();
      // 分析用：はじいた理由も残す（空欄・短すぎるものは除く）
      if (check.problem !== "short") {
        this.store.logEvent({ type: "reason_rejected", decisionId: def.id, reason, problem: check.problem! });
      }
      return;
    }
    const onSubmit = this.onSubmit;
    const choices = { ...this.choices };
    this.close();
    onSubmit(choices, reason);
  }
}
