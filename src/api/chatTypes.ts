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
