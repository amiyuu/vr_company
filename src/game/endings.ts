import {
  PUBLIC_SCOPE_DECISION,
  SCOPE_DECISION,
  allChoiceCombinations,
  choicesKey,
  estimateDecision,
  type DecisionChoices,
} from "../data/decisions";
import {
  ENDINGS,
  RELATION_PROBLEM_BELOW,
  describeProblem,
  type EndingId,
  type Problem,
} from "../data/endings";
import {
  BUDGET_MAN_YEN,
  RELATION_MAX,
  RELATION_MIN,
  daysLeftToLaunch,
  launchDateLabel,
  type ProjectState,
} from "../data/projectState";
import { CONFIDENTIAL_TROUBLE } from "../data/troubles";
import type { GameStore } from "../state/gameStore";

/** 結末の判定結果 */
export interface EndingResult {
  endingId: EndingId;
  problems: Problem[];
}

/** 状態から結末を判定する（問題の数で決める） */
export function judgeEnding(s: Pick<ProjectState, keyof ProjectState>): EndingResult {
  const problems: Problem[] = [];
  const cost = s.budgetEstimate ?? 0;
  if (cost > BUDGET_MAN_YEN) problems.push({ id: "overBudget", amount: cost - BUDGET_MAN_YEN });
  const lack = (s.plannedWorkDays ?? 0) - daysLeftToLaunch(s);
  if (lack > 0) problems.push({ id: "late", amount: lack });
  if (s.clientTrust < RELATION_PROBLEM_BELOW) problems.push({ id: "lowTrust" });
  if (s.staffCooperation < RELATION_PROBLEM_BELOW) problems.push({ id: "lowCooperation" });
  const ending = ENDINGS.find((e) => problems.length <= e.maxProblems)!;
  return { endingId: ending.id, problems };
}

/** 部長のひとこと（結末） */
export function endingMessage(result: EndingResult, state: ProjectState): string {
  const ending = ENDINGS.find((e) => e.id === result.endingId)!;
  const launch = launchDateLabel(state);
  // 2つ目にだけ「また、」を付ける（例：A。また、B。C）
  const problems = result.problems
    .map((p, i) => (i === 1 ? "また、" : "") + describeProblem(p, launch))
    .join("。");
  return ending.message.replace("{problems}", problems);
}

// --- 反実仮想（もし別の行動・判断をしていたら）---

/** フェーズ5でたどった道 */
export interface Path {
  scope: DecisionChoices;
  confidential: "prepared" | "rework";
  /** 判断2の選択（手戻りのときは無し） */
  publicScope?: string;
}

const clamp = (v: number) => Math.min(RELATION_MAX, Math.max(RELATION_MIN, v));

/**
 * フェーズ5の直前の状態から、道をたどったあとの状態を計算する。
 * 実際の処理（submitDecision・手戻り）と同じ順番・同じ値で計算する（テストで一致を確認）。
 */
export function simulatePath(baseline: ProjectState, path: Path): ProjectState {
  const s: ProjectState = structuredClone(baseline);
  const e1 = estimateDecision(SCOPE_DECISION, path.scope);
  if (!e1) throw new Error("判断1の選択がそろっていません");
  s.plannedWorkDays = e1.days;
  s.budgetEstimate = e1.cost;
  s.daysUsed += e1.calendarDays;
  s.launchDelayDays += e1.launchDelayDays;
  s.clientTrust = clamp(s.clientTrust + e1.hidden.clientTrust);
  s.staffCooperation = clamp(s.staffCooperation + e1.hidden.staffCooperation);

  const t = CONFIDENTIAL_TROUBLE;
  const risk = { id: t.itemId, status: path.confidential === "rework" ? "missed" : "found" } as const;
  s.risks = [...s.risks.filter((r) => r.id !== t.itemId), risk];
  if (path.confidential === "rework") {
    const c = t.rework.change;
    s.daysUsed += c.daysUsed;
    s.staffCooperation = clamp(s.staffCooperation + c.staffCooperation);
    s.clientTrust = clamp(s.clientTrust + c.clientTrust);
    return s;
  }
  if (path.publicScope) {
    const e2 = estimateDecision(PUBLIC_SCOPE_DECISION, { scope: path.publicScope });
    if (!e2) throw new Error("判断2の選択がありません");
    s.plannedWorkDays = (s.plannedWorkDays ?? 0) + e2.days;
    s.budgetEstimate = (s.budgetEstimate ?? 0) + e2.cost;
    s.daysUsed += e2.calendarDays;
    s.launchDelayDays += e2.launchDelayDays;
    s.clientTrust = clamp(s.clientTrust + e2.hidden.clientTrust);
    s.staffCooperation = clamp(s.staffCooperation + e2.hidden.staffCooperation);
  }
  return s;
}

interface Alternative {
  /** 何を変えたか（例："confidential=prepared,publicScope=internal"） */
  change: string;
  endingId: EndingId;
  problems: Problem[];
}

/**
 * 反実仮想のデータ：分岐・判断を1つずつ変えたら結末がどうなったか。
 * 振り返り（Step 6）で「ここで〜していれば」を示すのに使う。画面にはまだ出さない（研究の条件にするため）。
 */
export interface Counterfactuals {
  /** ③ 面談の時間内に聞き終えていたら（メールで使った日数がなかったら） */
  timeLimit: Alternative | null;
  /** ① 非公開の論文：反対の分岐になっていたら */
  confidential: Alternative[];
  /** 判断1：ほかの選び方（全通り） */
  scope: (Alternative & { cost: number; days: number })[];
  /** 判断2：ほかの選択肢（判断2があった場合） */
  publicScope: Alternative[];
}

function alternative(baseline: ProjectState, path: Path, change: string): Alternative {
  const r = judgeEnding(simulatePath(baseline, path));
  return { change, endingId: r.endingId, problems: r.problems };
}

export function computeCounterfactuals(
  baseline: ProjectState,
  path: Path,
  mailDays: number,
): Counterfactuals {
  const publicOptions = PUBLIC_SCOPE_DECISION.questions[0].options.map((o) => o.id);

  const confidential =
    path.confidential === "rework"
      ? publicOptions.map((id) =>
          alternative(baseline, { ...path, confidential: "prepared", publicScope: id }, `confidential=prepared,publicScope=${id}`),
        )
      : [alternative(baseline, { ...path, confidential: "rework", publicScope: undefined }, "confidential=rework")];

  const scope = allChoiceCombinations(SCOPE_DECISION).map((choices) => {
    const e = estimateDecision(SCOPE_DECISION, choices)!;
    return {
      ...alternative(baseline, { ...path, scope: choices }, `scope:${choicesKey(SCOPE_DECISION, choices)}`),
      cost: e.cost,
      days: e.days,
    };
  });

  const publicScope = path.publicScope
    ? publicOptions
        .filter((id) => id !== path.publicScope)
        .map((id) => alternative(baseline, { ...path, publicScope: id }, `publicScope=${id}`))
    : [];

  const timeLimit =
    mailDays > 0
      ? alternative({ ...baseline, daysUsed: baseline.daysUsed - mailDays }, path, `mailDays=0（${mailDays}日分）`)
      : null;

  return { timeLimit, confidential, scope, publicScope };
}

/** 今の挑戦で、メールでの質問に使った日数 */
export function countMailDays(store: GameStore): number {
  const attempt = store.getAttempt();
  return store
    .getLog()
    .filter((e) => e.attempt === attempt && e.type === "state_change" && e.cause === "trouble:timeLimit:mail")
    .reduce((sum, e) => {
      const d = e.type === "state_change" ? e.changes.daysUsed : undefined;
      return sum + (d ? Number(d.to) - Number(d.from) : 0);
    }, 0);
}

/** 今の挑戦で、面談中に山本さんにした質問の回数 */
export function countMeetingQuestions(store: GameStore): number {
  const attempt = store.getAttempt();
  return store
    .getLog()
    .filter((e) => e.attempt === attempt && e.type === "state_change" && e.cause === "meeting:question").length;
}

/** 実際にたどった道（フェーズ5の判断と分岐） */
export function getActualPath(store: GameStore): Path | null {
  const scope = store.getDecision(SCOPE_DECISION.id);
  const confidential = store.getBranch(CONFIDENTIAL_TROUBLE.branchId);
  if (!scope || (confidential !== "prepared" && confidential !== "rework")) return null;
  return {
    scope: scope.choices,
    confidential,
    publicScope: store.getDecision(PUBLIC_SCOPE_DECISION.id)?.choices.scope,
  };
}

/**
 * 結末を判定して記録する（1回の挑戦で1回だけ）。反実仮想のデータもあわせて残す。
 * @returns 部長のひとこと
 */
export function finalizeEnding(store: GameStore): string {
  const state = store.getProjectState();
  const result = judgeEnding(state);
  const message = endingMessage(result, structuredClone(state));
  if (store.getEnding()) return message;

  const baseline = store.getDecisionBaseline();
  const path = getActualPath(store);
  const counterfactuals =
    baseline && path ? computeCounterfactuals(baseline, path, countMailDays(store)) : null;
  store.recordEnding({ ...result, message, path, counterfactuals });
  return message;
}
