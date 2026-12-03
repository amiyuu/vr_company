/**
 * プロジェクトの状態の定義（シナリオデータ）。資料 8.3 の状態を最小限に絞ったもの。
 * 状態を変えるのはプログラム（トラブル・判断・手戻り）で、AIの会話内容には依存しない。
 * 数値は仮設定。
 */

/** シナリオの開始日（月・日）。サーバー側の前提「今日は12月1日」と合わせる */
export const START_DATE = { month: 12, day: 1 };
/** 顧客が希望する運用開始日（月・日）。開始日の翌年 */
export const LAUNCH_DATE = { month: 4, day: 1 };
/** 顧客の予算（万円） */
export const BUDGET_MAN_YEN = 300;

/** 信頼・協力度の範囲 */
export const RELATION_MIN = 0;
export const RELATION_MAX = 100;

export interface ProjectState {
  /** 開始日から使った日数（追加の面談・手戻りなどで増える）。画面上の「今日」が進む */
  daysUsed: number;
  /** 顧客（山本さん）との面談で使った時間（分） */
  clientMeetingMinutesUsed: number;
  /** 運用開始日を遅らせた日数（判断1で「遅らせる相談」を選ぶと増える） */
  launchDelayDays: number;
  /** 決めた内容で開発にかかる見込みの日数。判断1で決まるまで null（未定） */
  plannedWorkDays: number | null;
  /** 決めた内容での費用の見込み（万円）。判断1で決まるまで null（未定） */
  budgetEstimate: number | null;
  /** 顧客（山本さん）の信頼。画面には見せない（振り返りで見せる） */
  clientTrust: number;
  /** 現場（鈴木さん）の協力度。画面には見せない（振り返りで見せる） */
  staffCooperation: number;
  /** 見つけたリスク／見落としたリスク。画面には見せない */
  risks: { id: string; status: "found" | "missed" }[];
}

export const INITIAL_PROJECT_STATE: ProjectState = {
  daysUsed: 0,
  clientMeetingMinutesUsed: 0,
  launchDelayDays: 0,
  plannedWorkDays: null,
  budgetEstimate: null,
  clientTrust: 50,
  staffCooperation: 50,
  risks: [],
};

// --- 日付の計算（年をまたぐため、開始日を基準に日数で扱う） ---

const BASE_YEAR = 2026; // 計算用。画面には年を出さない（うるう年でない年）

function toTime(month: number, day: number, yearOffset: number) {
  return Date.UTC(BASE_YEAR + yearOffset, month - 1, day);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** 開始日から運用開始日までの日数（12月1日→4月1日で121日） */
export const DAYS_TO_LAUNCH =
  (toTime(LAUNCH_DATE.month, LAUNCH_DATE.day, 1) - toTime(START_DATE.month, START_DATE.day, 0)) /
  DAY_MS;

/** 開始日から days 日後の日付を「12月3日」の形で返す */
export function formatScenarioDate(days: number): string {
  const d = new Date(toTime(START_DATE.month, START_DATE.day, 0) + days * DAY_MS);
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
}

/** 運用開始日（遅らせた分を含む）を「4月1日」の形で返す */
export function launchDateLabel(state: Pick<ProjectState, "launchDelayDays">): string {
  return formatScenarioDate(DAYS_TO_LAUNCH + state.launchDelayDays);
}

/** 今日から運用開始日までの残り日数 */
export function daysLeftToLaunch(state: Pick<ProjectState, "daysUsed" | "launchDelayDays">): number {
  return DAYS_TO_LAUNCH + state.launchDelayDays - state.daysUsed;
}
