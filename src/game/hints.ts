import { DIFFICULTIES } from "../data/difficulty";
import { INFO_ITEMS } from "../data/infoItems";
import type { GameStore, StoredMessage } from "../state/gameStore";

/**
 * 発言に付けるヒントの文言を返す。ヒント不要なら null。
 * - 💡＋項目名（かんたん）：まだこの発言から記録していない項目名を示す
 * - 💡のみ（ふつう・むずかしい）：この発言から一度も記録していなければ表示
 */
export function getMessageHint(
  store: GameStore,
  npcId: string,
  messageIndex: number,
  message: StoredMessage,
): string | null {
  const { difficulty, hintsEnabled } = store.getSettings();
  if (!hintsEnabled || message.speaker !== "npc") return null;
  const detected = message.detected ?? [];
  if (detected.length === 0) return null;

  const records = store.getRecordsFromMessage(npcId, messageIndex);

  if (DIFFICULTIES[difficulty].hintDetail === "item") {
    const recordedItems = new Set(records.map((r) => r.itemId));
    const labels = detected
      .filter((f) => !recordedItems.has(f.itemId))
      .map((f) => INFO_ITEMS.find((item) => item.id === f.itemId)?.label)
      .filter(Boolean);
    return labels.length > 0 ? `💡 ${labels.join("・")}に関する情報があります` : null;
  }

  return records.length === 0 ? "💡" : null;
}
