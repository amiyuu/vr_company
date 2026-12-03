import { PHASES } from "../data/scenario";
import type { GameStore } from "./gameStore";

/** 書き出すファイルの形式（形式を変えたら上げる。分析スクリプト側で見分けるため） */
const LOG_FORMAT = "vr-company-log";
// 2：プロジェクトの状態（state.project）と状態の変化（state_change）を追加
// 3：判断（decision・decision_open）、トラブル（trouble）、state.decisions を追加
// 4：分岐（trouble の branch・evidence）、state.branches を追加
// 5：結末（ending）と反実仮想のデータ（state.ending.counterfactuals）、state.decisionBaseline を追加
// 6：設定に実験のグループ（group・feedback）、理由をはじいた記録（reason_rejected）、成果物（deliverable・state.requirementsDoc）を追加
// 7：合同会議（joint_meeting_*・state.jointMeeting）を追加
const LOG_FORMAT_VERSION = 7;
/** シナリオの識別子（2本目のシナリオを作ったときに見分けるため） */
const SCENARIO_ID = "thesis-archive";

/**
 * 行動ログと、その時点の状態（会話・記録・メモ）をまとめたデータを作る。
 * 研究の分析と、教員への提出に使う。
 */
export function buildLogExport(store: GameStore) {
  const log = store.getLog();
  const phase = PHASES.find((p) => p.id === store.getPhaseId());
  return {
    format: LOG_FORMAT,
    version: LOG_FORMAT_VERSION,
    scenarioId: SCENARIO_ID,
    exportedAt: new Date().toISOString(),
    settings: store.getSettings(),
    summary: {
      attempts: store.getAttempt(),
      currentPhase: phase ? { id: phase.id, title: phase.title } : null,
      firstEventAt: log.length > 0 ? new Date(log[0].t).toISOString() : null,
      eventCount: log.length,
      playerMessages: log.filter((e) => e.type === "message" && e.speaker === "player").length,
      records: store.getRecords().length,
      reports: store.getConsultCount(),
    },
    // 現在の挑戦の状態（リセット前の挑戦の内容は events に残っている）
    state: {
      phaseHistory: store.getPhaseHistory(),
      records: store.getRecords(),
      memo: store.getMemo(),
      // 日程・予算・信頼・協力度・リスク（信頼・協力度は画面には出していない値）
      project: store.getProjectState(),
      // 判断の結果（選んだ内容と理由）
      decisions: store.getDecisions(),
      // 行動によって分かれた分岐
      branches: store.getBranches(),
      // 最初の判断の直前の状態（反実仮想の計算の出発点）
      decisionBaseline: store.getDecisionBaseline(),
      // 結末・たどった道・反実仮想のデータ
      ending: store.getEnding(),
      // 成果物：要件定義書（提出前なら下書き）
      requirementsDoc: store.getRequirementsDoc(),
      // 合同会議（指摘・回答・受け止め）
      jointMeeting: store.getJointMeeting(),
    },
    events: log,
  };
}

/** 行動ログをJSONファイルとしてダウンロードさせる */
export function downloadLogExport(store: GameStore) {
  const data = buildLogExport(store);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  a.href = url;
  a.download = `vr-company-log_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
