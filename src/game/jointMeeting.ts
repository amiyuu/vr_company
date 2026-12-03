import { MEETING_SPEAKERS, type MeetingFacts } from "../data/jointMeeting";
import { BUDGET_MAN_YEN, formatScenarioDate, launchDateLabel } from "../data/projectState";
import { REQUIREMENT_ROWS } from "../data/requirementsDoc";
import type { GameStore, JointMeetingTurn } from "../state/gameStore";
import { getActualPath } from "./endings";
import { buildRequirementRows, buildScheduleFromStore, isRequirementsDocSubmitted } from "./requirementsDoc";

/**
 * 合同会議（6e）。指摘を選ぶのも、話す順番もプログラム。AIは指摘を言い換え、回答を受け止めるだけ。
 * 会議の内容は結末を変えない。
 */

/** 「今回の扱い」が、入れない（後回し・しない）ことを表すか */
const LATER = /後回し|今回はしない/;
/** 入れる・入れないを判断する行（公開範囲は「入れる／入れない」ではないので除く） */
const INCLUDE_ROWS = new Set(["paper", "fullText", "login"]);

/** 指摘を選ぶ材料を、状態と要件定義書から作る */
export function buildMeetingFacts(store: GameStore): MeetingFacts {
  const state = store.getProjectState();
  const schedule = buildScheduleFromStore(store);
  const path = getActualPath(store);
  const doc = store.getRequirementsDoc();
  const rows = buildRequirementRows(store).filter((r) => INCLUDE_ROWS.has(r.id));
  const priority = (id: string) => doc?.priorities[id];
  const high = rows.find((r) => priority(r.id) === "高" && LATER.test(r.status));
  const low = rows.find((r) => priority(r.id) === "低" && !LATER.test(r.status));
  return {
    lateDays: Math.max(0, schedule.end - schedule.launch),
    overBudget: Math.max(0, (state.budgetEstimate ?? 0) - BUDGET_MAN_YEN),
    launchDelayed: state.launchDelayDays > 0,
    launchLabel: launchDateLabel(state),
    endLabel: formatScenarioDate(schedule.end),
    scope: path?.scope ?? {},
    confidential: path?.confidential ?? null,
    publicScope: path?.publicScope ?? null,
    highButLater: high ? { label: shortLabel(high.id), status: high.status } : null,
    lowButIncluded: low ? { label: shortLabel(low.id), status: low.status } : null,
  };
}

/** 要件の名前（括弧の補足を除く） */
function shortLabel(rowId: string): string {
  const label = REQUIREMENT_ROWS.find((r) => r.id === rowId)?.label ?? rowId;
  return label.replace(/（.*?）/g, "");
}

/** 各人の指摘を決める（条件に合う最初の1つ） */
export function chooseMeetingPoints(facts: MeetingFacts): JointMeetingTurn[] {
  return MEETING_SPEAKERS.map((s) => {
    const point = s.points.find((p) => p.when(facts))!;
    return { npcId: s.npcId, pointId: point.id, point: point.text(facts) };
  });
}

/** AIに渡す、要件定義書の要約（NPCが話してよい数値の出どころにもなる） */
export function summarizeRequirementsDoc(store: GameStore): string {
  const doc = store.getRequirementsDoc();
  const state = store.getProjectState();
  const schedule = buildScheduleFromStore(store);
  const rows = buildRequirementRows(store)
    .map((r) => `${r.label}：${r.status}（優先度：${doc?.priorities[r.id] ?? "未選択"}）`)
    .join("／");
  return [
    `目的：${doc?.purpose ?? ""}`,
    `利用者：${doc?.users ?? ""}`,
    `要件：${rows}`,
    `費用の見込み：${state.budgetEstimate ?? 0}万円（予算は300万円）`,
    `スケジュール：${formatScenarioDate(schedule.end)}ごろに終わる見込み（運用開始は${launchDateLabel(state)}）`,
    `リスク・確認が必要なこと：${doc?.risks ?? ""}`,
  ].join("\n");
}

/** 合同会議をまだ終えていないか（要件定義書は提出済みで、結末はまだ） */
export function needsJointMeeting(store: GameStore): boolean {
  return isRequirementsDocSubmitted(store) && !store.getJointMeeting()?.finishedAt && !store.getEnding();
}

/** 会議を始める（始めていれば何もしない）。指摘はこの時点で決めて保存する */
export function startJointMeeting(store: GameStore) {
  if (store.getJointMeeting()) return;
  store.startJointMeeting(chooseMeetingPoints(buildMeetingFacts(store)));
}
