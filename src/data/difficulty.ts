/**
 * 難易度ごとの設定。記録の形式・ヒントの詳しさ・項目一覧の見せ方を切り替える。
 */
export type Difficulty = "easy" | "normal" | "hard";

export interface DifficultyConfig {
  label: string;
  description: string;
  /** item：決められた項目から選んで記録／free：見出しを自分で書いて記録 */
  recordMode: "item" | "free";
  /** item：💡＋項目名／mark：💡のみ */
  hintDetail: "item" | "mark";
  /** full：項目一覧を表示／count：件数のみ／hidden：表示しない */
  checklist: "full" | "count" | "hidden";
  /** 難易度を選んだときの💡ヒントの初期状態（あとから業務ノートで切り替え可能） */
  defaultHints: boolean;
  /** 顧客との面談の持ち時間（分）。null は時間の制約なし（③ 時間の制約） */
  meetingMinutes: number | null;
  /**
   * 判断1の画面で見込みをどこまで見せるか。
   * detail：選択肢ごとの費用・日数と合計／total：合計だけ／none：見せない（業務ノートの記録から自分で計算する）
   */
  decisionPreview: "detail" | "total" | "none";
}

export const DIFFICULTIES: Record<Difficulty, DifficultyConfig> = {
  easy: {
    label: "かんたん",
    description: "集めるべき項目が見え、ヒントに項目名も表示されます。記録は項目を選んで行います。",
    recordMode: "item",
    hintDetail: "item",
    checklist: "full",
    defaultHints: true,
    meetingMinutes: null,
    decisionPreview: "detail",
  },
  normal: {
    label: "ふつう",
    description: "記録の見出しは自分で考えます。ヒントは💡のみ、集めた重要情報は件数だけ分かります。",
    recordMode: "free",
    hintDetail: "mark",
    checklist: "count",
    defaultHints: true,
    meetingMinutes: 30,
    decisionPreview: "total",
  },
  hard: {
    label: "むずかしい",
    description: "記録の見出しは自分で考えます。💡ヒントは最初OFFで、何を集めるべきかも表示されません。",
    recordMode: "free",
    hintDetail: "mark",
    checklist: "hidden",
    defaultHints: false,
    meetingMinutes: 21,
    decisionPreview: "none",
  },
};

export const DIFFICULTY_ORDER: Difficulty[] = ["easy", "normal", "hard"];
