import { DIFFICULTIES } from "../data/difficulty";
import { getCurrentPhase, getObjective, getPhaseNumber, getPhaseProgress } from "../game/scenario";
import {
  BUDGET_MAN_YEN,
  daysLeftToLaunch,
  formatScenarioDate,
  launchDateLabel,
} from "../data/projectState";
import { DEBUG_MODE } from "../debug";
import type { GameStore } from "../state/gameStore";

/** ?debug のときは、画面に見せない状態（信頼・協力度・リスク）も表示する */
const SHOW_HIDDEN_STATE = DEBUG_MODE;

/**
 * 画面左上の「現在のフェーズ」と「次にやること」の表示。
 * 情報がそろったかどうかの表示は難易度に合わせる（むずかしいでは出さない）。
 */
export class ObjectiveHUD {
  private readonly phaseEl: HTMLElement;
  private readonly textEl: HTMLElement;
  private readonly progressEl: HTMLElement;
  private readonly scheduleEl: HTMLElement;
  private readonly budgetEl: HTMLElement;
  private readonly hiddenEl: HTMLElement;
  private readonly store: GameStore;

  constructor(store: GameStore) {
    this.store = store;
    const root = document.getElementById("objective")!;
    this.phaseEl = root.querySelector(".objective-phase")!;
    this.textEl = root.querySelector(".objective-text")!;
    this.progressEl = root.querySelector(".objective-progress")!;
    this.scheduleEl = root.querySelector(".status-schedule")!;
    this.budgetEl = root.querySelector(".status-budget")!;
    this.hiddenEl = root.querySelector(".status-hidden")!;
    store.subscribe(() => this.render());
    this.render();
  }

  render() {
    const phase = getCurrentPhase(this.store);
    const { index, total } = getPhaseNumber(this.store);
    const checklist = DIFFICULTIES[this.store.getSettings().difficulty].checklist;
    const progress = getPhaseProgress(this.store);

    this.phaseEl.textContent = `フェーズ ${index} / ${total}：${phase.title}`;
    this.textEl.textContent = getObjective(this.store);
    this.renderStatus();

    const showProgress = checklist !== "hidden" && progress.total > 0;
    this.progressEl.classList.toggle("hidden", !showProgress);
    if (!showProgress) return;

    const ready = progress.done >= progress.total;
    this.progressEl.classList.toggle("ready", ready);
    this.progressEl.textContent = ready
      ? "✅ 必要な情報がそろいました。佐藤部長に報告しましょう"
      : `このフェーズで記録した重要な情報：${progress.done} / ${progress.total}`;
  }

  /** 日程と予算（画面に見せる状態） */
  private renderStatus() {
    const s = this.store.getProjectState();
    const daysLeft = daysLeftToLaunch(s);

    let schedule = `📅 今日 ${formatScenarioDate(s.daysUsed)}｜${launchDateLabel(s)}の運用開始まで${daysLeft}日`;
    let scheduleOver = false;
    if (s.plannedWorkDays !== null) {
      const slack = daysLeft - s.plannedWorkDays;
      scheduleOver = slack < 0;
      schedule += slack >= 0 ? `（余裕 ${slack}日）` : `（${-slack}日足りない）`;
    }
    this.scheduleEl.textContent = schedule;
    this.scheduleEl.classList.toggle("over", scheduleOver);

    const estimate = s.budgetEstimate === null ? "未定" : `${s.budgetEstimate}万円`;
    this.budgetEl.textContent = `💰 予算 ${BUDGET_MAN_YEN}万円｜見込み ${estimate}`;
    this.budgetEl.classList.toggle("over", s.budgetEstimate !== null && s.budgetEstimate > BUDGET_MAN_YEN);

    this.hiddenEl.classList.toggle("hidden", !SHOW_HIDDEN_STATE);
    if (SHOW_HIDDEN_STATE) {
      const risks = s.risks.map((r) => `${r.id}:${r.status}`).join(", ") || "なし";
      this.hiddenEl.textContent = `🔒 顧客の信頼 ${s.clientTrust}／現場の協力度 ${s.staffCooperation}／リスク ${risks}`;
    }
  }
}
