import { DECISIONS, type DecisionChoices } from "../data/decisions";
import {
  DOC_TEXT_FIELDS,
  PRIORITIES,
  REQUIREMENT_ROWS,
  SCHEDULE_TASKS,
  type RequirementRow,
} from "../data/requirementsDoc";
import { daysLeftToLaunch, type ProjectState } from "../data/projectState";
import type { GameStore, RequirementsDocRecord } from "../state/gameStore";
import { checkReason } from "./reasonCheck";

/** 判断の選択肢（判断 id・質問 id・選んだ選択肢 id から） */
function chosenOption(decisionId: string | undefined, questionId: string | undefined, choices: Record<string, DecisionChoices>) {
  if (!decisionId || !questionId) return null;
  const def = DECISIONS.find((d) => d.id === decisionId);
  const q = def?.questions.find((x) => x.id === questionId);
  const id = choices[decisionId]?.[questionId];
  return q?.options.find((o) => o.id === id) ?? null;
}

/** 判断の結果（判断 id → 選択） */
function decisionChoices(store: GameStore): Record<string, DecisionChoices> {
  return Object.fromEntries(Object.entries(store.getDecisions()).map(([id, d]) => [id, d.choices]));
}

/** 要件一覧の「今回の扱い」（判断の内容からプログラムが作る） */
export function requirementStatus(row: RequirementRow, choices: Record<string, DecisionChoices>): string {
  if (row.fixedText) return row.fixedText;
  return chosenOption(row.decisionId, row.questionId, choices)?.label ?? row.fallbackText ?? "未定";
}

export function buildRequirementRows(store: GameStore) {
  const choices = decisionChoices(store);
  return REQUIREMENT_ROWS.map((row) => ({ ...row, status: requirementStatus(row, choices) }));
}

export interface ScheduleTask {
  label: string;
  /** 開始日（シナリオ開始日からの日数） */
  start: number;
  days: number;
}

export interface Schedule {
  /** 今日（シナリオ開始日からの日数） */
  today: number;
  /** 運用開始日（シナリオ開始日からの日数） */
  launch: number;
  tasks: ScheduleTask[];
  /** 全部終わる日（シナリオ開始日からの日数） */
  end: number;
}

/** スケジュール（ガントチャート）：今日から、選んだ作業を順に並べる（田中さんの「単純に足す」見積もりと同じ） */
export function buildSchedule(state: ProjectState, choices: Record<string, DecisionChoices>): Schedule {
  const today = state.daysUsed;
  let cursor = today;
  const tasks: ScheduleTask[] = [];
  for (const t of SCHEDULE_TASKS) {
    const days = t.days ?? chosenOption(t.decisionId, t.questionId, choices)?.days ?? 0;
    if (days <= 0) continue;
    tasks.push({ label: t.label, start: cursor, days });
    cursor += days;
  }
  return { today, launch: today + daysLeftToLaunch(state), tasks, end: cursor };
}

export function buildScheduleFromStore(store: GameStore): Schedule {
  return buildSchedule(store.getProjectState(), decisionChoices(store));
}

export function emptyRequirementsDoc(): RequirementsDocRecord {
  return { purpose: "", users: "", priorities: {}, notes: {}, risks: "" };
}

/** 提出前のチェック。足りないところがあれば、画面に出す一言を返す */
export function validateRequirementsDoc(doc: RequirementsDocRecord): string | null {
  const purpose = checkReason(doc.purpose, DOC_TEXT_FIELDS.purpose.minLength, "目的", "誰が、何に困っていて、どう良くするのか");
  if (!purpose.ok) return purpose.message ?? null;
  if (doc.users.trim().length < DOC_TEXT_FIELDS.users.minLength) return "「利用者」を書いてください";
  const missing = REQUIREMENT_ROWS.find((r) => !PRIORITIES.includes(doc.priorities[r.id] as never));
  if (missing) return `「${missing.label}」の優先度を選んでください`;
  const risks = checkReason(doc.risks, DOC_TEXT_FIELDS.risks.minLength, "リスク・確認が必要なこと", "後から問題になりそうなこと");
  if (!risks.ok) return risks.message ?? null;
  return null;
}

export function isRequirementsDocSubmitted(store: GameStore): boolean {
  return Boolean(store.getRequirementsDoc()?.submittedAt);
}
