/**
 * 振り返り（反実仮想のフィードバック）を見せるかどうかの実験条件。
 * 教員が URL の ?group=A / ?group=B でグループを分ける（学生には意味が分からない名前にしている）。
 * どちらの条件でも、反実仮想のデータ自体は行動ログに記録する。
 */

export type FeedbackCondition = "on" | "off";

/** グループ名 → 振り返りを見せるか */
export const FEEDBACK_GROUPS: Record<string, FeedbackCondition> = {
  A: "on",
  B: "off",
};

/** グループの指定がないとき（ふだんの利用・試しプレイ） */
export const DEFAULT_FEEDBACK: FeedbackCondition = "on";

/** URL の ?group= を読む。知らない名前・指定なしは null */
export function groupFromUrl(search: string): string | null {
  const value = new URLSearchParams(search).get("group")?.trim().toUpperCase();
  return value && value in FEEDBACK_GROUPS ? value : null;
}
