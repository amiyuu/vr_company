import type { MeetingContext } from "../api/chatTypes";
import { DIFFICULTIES } from "../data/difficulty";
import {
  DAYS_PER_MAIL_QUESTION,
  MEETING_NPC_ID,
  MEETING_PHASE_IDS,
  MINUTES_PER_QUESTION,
} from "../data/meeting";
import type { GameStore } from "../state/gameStore";

export interface MeetingStatus {
  totalMinutes: number;
  minutesUsed: number;
  minutesLeft: number;
  /** 面談の時間が終わり、メールでのやり取りになっているか */
  byMail: boolean;
}

/**
 * ③ 時間の制約の判定（プログラムが決める。AIには結果だけを伝える）。
 * 時間の制約がかからない相手・フェーズ・難易度では null。
 */
export function getMeetingStatus(store: GameStore, npcId: string): MeetingStatus | null {
  if (npcId !== MEETING_NPC_ID) return null;
  if (!MEETING_PHASE_IDS.includes(store.getPhaseId())) return null;
  const totalMinutes = DIFFICULTIES[store.getSettings().difficulty].meetingMinutes;
  if (totalMinutes === null) return null;
  const minutesUsed = store.getProjectState().clientMeetingMinutesUsed;
  const minutesLeft = Math.max(0, totalMinutes - minutesUsed);
  return { totalMinutes, minutesUsed, minutesLeft, byMail: minutesLeft < MINUTES_PER_QUESTION };
}

/** これから送る質問について、AIに伝える面談の状況（質問のあとの残り時間） */
export function previewQuestion(store: GameStore, npcId: string): MeetingContext | undefined {
  const status = getMeetingStatus(store, npcId);
  if (!status) return undefined;
  if (status.byMail) {
    return { totalMinutes: status.totalMinutes, minutesLeft: 0, byMail: true };
  }
  return {
    totalMinutes: status.totalMinutes,
    minutesLeft: Math.max(0, status.minutesLeft - MINUTES_PER_QUESTION),
    byMail: false,
  };
}

/** 質問に返答があったら、面談の時間（時間が終わっていれば日程）を使う */
export function commitQuestion(store: GameStore, npcId: string) {
  const status = getMeetingStatus(store, npcId);
  if (!status) return;
  if (status.byMail) {
    store.applyStateChange(
      { daysUsed: DAYS_PER_MAIL_QUESTION },
      "trouble:timeLimit:mail",
      "面談の時間が終わったあと、メールで質問した",
    );
  } else {
    store.applyStateChange(
      { clientMeetingMinutesUsed: MINUTES_PER_QUESTION },
      "meeting:question",
    );
  }
}
