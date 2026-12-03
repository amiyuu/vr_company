import { DIFFICULTIES } from "../data/difficulty";
import {
  choicesKey,
  estimateDecision,
  type DecisionChoices,
  type DecisionDefinition,
} from "../data/decisions";
import { BUDGET_MAN_YEN, daysLeftToLaunch, launchDateLabel } from "../data/projectState";
import type { GameStore } from "../state/gameStore";

/**
 * 判断の結果を状態に反映し、上司の返答を決める（プログラムが決める。AIは使わない）。
 * @returns 上司（佐藤部長）の返答
 */
export function submitDecision(
  store: GameStore,
  def: DecisionDefinition,
  choices: DecisionChoices,
  reason: string,
): string {
  const estimate = estimateDecision(def, choices);
  if (!estimate) throw new Error("選ばれていない質問があります");
  // 反実仮想の計算の出発点として、最初の判断の直前の状態を残す
  if (!def.additive) store.saveDecisionBaseline();
  const before = store.getProjectState();
  // 判断2のように、判断1の案に足す判断では、今の見込みに加える
  const plannedDays = (def.additive ? (before.plannedWorkDays ?? 0) : 0) + estimate.days;
  const plannedCost = (def.additive ? (before.budgetEstimate ?? 0) : 0) + estimate.cost;

  store.recordDecision(
    def.id,
    { choices, reason },
    {
      estimate: {
        cost: estimate.cost,
        days: estimate.days,
        launchDelayDays: estimate.launchDelayDays,
        daysLeft:
          daysLeftToLaunch(before) + estimate.launchDelayDays - estimate.calendarDays,
      },
      preview: DIFFICULTIES[store.getSettings().difficulty].decisionPreview,
    },
  );
  store.applyStateChange(
    {
      plannedWorkDays: plannedDays,
      budgetEstimate: plannedCost,
      daysUsed: estimate.calendarDays,
      launchDelayDays: estimate.launchDelayDays,
      clientTrust: estimate.hidden.clientTrust,
      staffCooperation: estimate.hidden.staffCooperation,
    },
    `decision:${def.id}:${choicesKey(def, choices)}`,
  );

  const choice = def.questions[0].options.find((o) => o.id === choices[def.questions[0].id])?.label ?? "";
  const ack = def.ack.replace("{choice}", choice);
  return managerResponse(store, ack, estimate.launchDelayDays > 0, estimate.calendarDays);
}

/** 決めた案が予算・期間に収まるかで、部長の返答を変える */
function managerResponse(store: GameStore, ack: string, delayed: boolean, calendarDays: number): string {
  const s = store.getProjectState();
  const cost = s.budgetEstimate ?? 0;
  const lackDays = (s.plannedWorkDays ?? 0) - daysLeftToLaunch(s);
  const launch = launchDateLabel(s);
  const overBudget = cost > BUDGET_MAN_YEN;
  const late = lackDays > 0;

  const parts = [ack];
  if (calendarDays > 0) {
    parts.push(`確認には${calendarDays}日ほどかかりますね。`);
  }
  if (!overBudget && !late) {
    parts.push(`見込みは${cost}万円で、${launch}の運用開始にも間に合う案ですね。`);
  } else if (overBudget && late) {
    parts.push(
      `ただ、この内容だと見込みは${cost}万円で予算の${BUDGET_MAN_YEN}万円を超えますし、${launch}の運用開始にも${lackDays}日足りません。山本さんには、費用と時期の両方を相談することになりますね。`,
    );
  } else if (overBudget) {
    parts.push(
      `ただ、この内容だと見込みは${cost}万円で、予算の${BUDGET_MAN_YEN}万円を超えます。足りない分をどうするか、山本さんに相談が必要になりますね。`,
    );
  } else {
    parts.push(
      `ただ、この内容だと、${launch}の運用開始に${lackDays}日足りません。どう間に合わせるか、山本さんに相談が必要になりますね。`,
    );
  }
  if (delayed) {
    parts.push("運用開始を遅らせる件は、早く使い始めたい山本さんにとっては大きな話です。丁寧に説明しましょう。");
  }
  return parts.join("");
}
