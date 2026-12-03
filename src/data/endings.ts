/**
 * 結末の定義（シナリオデータ）。結末はプログラムが状態から判定する（AIには任せない）。
 * 数値・セリフは仮設定。
 */

/** 信頼・協力度がこれより低いと「関係に問題がある」とみなす */
export const RELATION_PROBLEM_BELOW = 40;

/** 信頼・協力度を言葉で見せるときの区切り（振り返り用） */
export function relationLevel(value: number): string {
  if (value >= 60) return "高い";
  if (value >= RELATION_PROBLEM_BELOW) return "ふつう";
  return "低い";
}

export type EndingId = "good" | "normal" | "bad";

/** 結末の判定に使う問題 */
export type ProblemId = "overBudget" | "late" | "lowTrust" | "lowCooperation";

export interface Problem {
  id: ProblemId;
  /** 超えた金額（万円）・足りない日数など */
  amount?: number;
}

export interface EndingDefinition {
  id: EndingId;
  label: string;
  /** 問題の数がこの範囲なら、この結末 */
  maxProblems: number;
  /** 部長のひとこと。{problems} は問題を並べた文 */
  message: string;
}

/** 問題の数が少ない順に判定する */
export const ENDINGS: EndingDefinition[] = [
  {
    id: "good",
    label: "良い結果",
    maxProblems: 0,
    message:
      "予算と期間に収まり、山本さんと鈴木さん、両方の事情をふまえた内容になっていますね。今日の会議で出た点を反映して、正式な合意に進みましょう。お疲れさまでした。",
  },
  {
    id: "normal",
    label: "まずまずの結果",
    maxProblems: 1,
    message:
      "要件定義書はまとまりましたが、{problems}。今日の会議で出た点もふまえて、もう一度相談しましょう。お疲れさまでした。",
  },
  {
    id: "bad",
    label: "厳しい結果",
    maxProblems: Infinity,
    message:
      "確認したところ、{problems}。このまま進めると、プロジェクトは難しくなりそうです。関係者と相談して、方針を見直す必要がありますね。",
  },
];

/** 問題を部長のセリフに入れるときの言い方 */
export function describeProblem(p: Problem, launchLabel: string): string {
  switch (p.id) {
    case "overBudget":
      return `費用が予算を${p.amount}万円超えています`;
    case "late":
      return `${launchLabel}の運用開始に${p.amount}日足りません`;
    case "lowTrust":
      return "山本さんとの信頼関係に不安が残っています";
    case "lowCooperation":
      return "現場の鈴木さんの協力を得にくくなっています";
  }
}
