/**
 * 成果物：要件定義書（シナリオデータ）。
 * 要件一覧の「今回の扱い」とスケジュールは、判断1・2の内容からプログラムが作る。
 * プレーヤーは、目的・利用者・各要件の優先度と根拠・リスクを書く。
 * 別のシナリオでは、この表の行とスケジュールの作業を差し替える。
 */

export const REQUIREMENTS_DOC_BUTTON = "📄 要件定義書を作る";

export type Priority = "高" | "中" | "低";
export const PRIORITIES: Priority[] = ["高", "中", "低"];

/** 要件一覧の行。decision と question で、判断のどの選択から「今回の扱い」を出すかを決める */
export interface RequirementRow {
  id: string;
  label: string;
  /** 判断で決まらない、必ず入れる要件 */
  fixedText?: string;
  decisionId?: string;
  questionId?: string;
  /** 判断がなかった場合（手戻りで判断2がない等）の扱い */
  fallbackText?: string;
}

export const REQUIREMENT_ROWS: RequirementRow[] = [
  { id: "search", label: "基本の検索（タイトル・著者・年度・キーワード）", fixedText: "入れる" },
  { id: "paper", label: "紙だけの論文（約2,000件）の電子化", decisionId: "scope", questionId: "paper" },
  { id: "fullText", label: "直近5年分のPDFの本文検索", decisionId: "scope", questionId: "fullText" },
  { id: "login", label: "学内アカウントでのログイン連携", decisionId: "scope", questionId: "login" },
  {
    id: "publicScope",
    label: "公開範囲（非公開の論文の扱い）",
    decisionId: "publicScope",
    questionId: "scope",
    fallbackText: "ひとまず学内限定（見直し）",
  },
];

/** スケジュール（ガントチャート）の作業。days が 0 の作業は出さない */
export interface ScheduleTaskDef {
  label: string;
  /** 固定の日数 */
  days?: number;
  /** 判断の選択から日数を取る */
  decisionId?: string;
  questionId?: string;
}

export const SCHEDULE_TASKS: ScheduleTaskDef[] = [
  { label: "基本の検索", days: 60 },
  { label: "紙の論文の電子化", decisionId: "scope", questionId: "paper" },
  { label: "本文検索", decisionId: "scope", questionId: "fullText" },
  { label: "ログイン連携", decisionId: "scope", questionId: "login" },
  { label: "非公開の論文を除く仕組み", decisionId: "publicScope", questionId: "scope" },
  { label: "テストと受け入れ確認", days: 14 },
];

/** 書いてもらう文章の欄 */
export const DOC_TEXT_FIELDS = {
  purpose: {
    label: "目的（このシステムで、何を解決するのか）",
    placeholder: "例：誰が、何に困っていて、それをどう良くするのか",
    minLength: 10,
  },
  users: {
    label: "利用者（誰が使うのか）",
    placeholder: "例：ヒアリングで聞いた利用者",
    minLength: 2,
  },
  risks: {
    label: "リスク・確認が必要なこと",
    placeholder: "例：後から問題になりそうなこと、関係者にまだ確認していないこと",
    minLength: 10,
  },
} as const;
