/** ブラウザとサーバーで共有するAPIの型 */
export interface ChatMessage {
  speaker: "player" | "npc";
  text: string;
}

export interface ChatRequest {
  npcId: string;
  /** 会話履歴。最後の要素がプレーヤーの最新の発言 */
  history: ChatMessage[];
  /** 現在の業務の状況（進行を把握している人物＝上司にだけ使われる） */
  progress?: { phaseTitle: string; objective: string };
  /** シナリオ上の今日の日付（例：「12月3日」）。全員の前提になる */
  today?: string;
  /** 顧客との面談の状況（③ 時間の制約。かかっていないときは省略） */
  meeting?: MeetingContext;
  /** 合同会議での発言（6e。会議のときだけ） */
  jointMeeting?: JointMeetingContext;
}

/**
 * 合同会議の状況。何を指摘するかはプログラムが決め、AIは自分の言葉にするだけ。
 * - comment：指摘を言う（history は新人の説明1つだけ）
 * - reaction：新人の回答を受け止める（history は 説明・指摘・回答）
 */
export interface JointMeetingContext {
  stage: "comment" | "reaction";
  /** 要件定義書の要約 */
  docSummary: string;
  /** プログラムが選んだ指摘の中身 */
  point: string;
}

/** 面談の状況。判定はプログラムが行い、AIには結果だけを伝える */
export interface MeetingContext {
  /** 面談の持ち時間（分） */
  totalMinutes: number;
  /** この質問のあとの残り時間（分） */
  minutesLeft: number;
  /** 面談の時間が終わり、メールで返信している */
  byMail: boolean;
}

export interface ChatResponse {
  reply?: string;
  /** 作り直しても直らず、定型の返答に差し替えたか（行動ログ用） */
  usedFallback?: boolean;
  error?: string;
}

export interface ExtractRequest {
  /** 発言者のNPC。省略時はプレーヤー自身の記録として扱う */
  npcId?: string;
  question: string;
  reply: string;
}

export interface ExtractedFact {
  itemId: string;
  value: string;
}

export interface ExtractResponse {
  found?: ExtractedFact[];
  error?: string;
}
