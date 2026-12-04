/**
 * ③ 時間の制約：顧客との面談（シナリオデータ）。数値は仮設定。
 * - 面談の持ち時間は難易度で決まる（src/data/difficulty.ts の meetingMinutes）
 * - 1回の質問で一定の時間を使う。時間が終わったら、追加の質問はメールになり、1回ごとに日程を使う
 * - 持ち時間はゲーム全体で1つ。顧客ヒアリングのあとに山本さんへ戻って聞いた分も、同じ持ち時間から使う
 * - 合同会議（src/ui/jointMeetingUI.ts）は別枠で、時間を数えない
 * - 鈴木さん・田中さんには時間の制約をかけない
 */

/** 時間の制約がかかる相手 */
export const MEETING_NPC_ID = "client";
/** 1回の質問で使う時間（分） */
export const MINUTES_PER_QUESTION = 3;
/** 時間が終わったあと、メールでの質問1回で使う日数 */
export const DAYS_PER_MAIL_QUESTION = 1;
/** 残り時間がこれ以下になったら、NPCが残りわずかだと伝える（分） */
export const MEETING_LOW_MINUTES = 6;
