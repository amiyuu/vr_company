/**
 * 判断の理由が「文章」になっているかを、プログラムで確かめる（AIは使わない）。
 * 中身の良し悪しは判定しない。「aassss…」「っっっっ…」のような、意味のない入力だけをはじく。
 * 理由は評価項目「意思決定」と研究の分析に使うため。
 */

/** 文字数に数えない記号・空白 */
const IGNORED = /[\s　、。，．,.!?！？・…ー〜~「」『』（）()［］\[\]【】:：;；"'“”‘’\-－_／/]/g;
/** 日本語の文字（ひらがな・カタカナ・漢字）。小さい「っ」「ゃ」などは除く */
const JAPANESE = /[ぁ-んァ-ヶ一-龯々]/g;
const SMALL_KANA = /[ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ]/g;

/** 異なる文字がこれより少ないと、同じ文字の繰り返しとみなす */
const MIN_DISTINCT_CHARS = 6;
/** 1つの文字がこれより多い割合を占めると、繰り返しとみなす */
const MAX_SAME_CHAR_RATIO = 0.4;
/** 日本語の文字がこれより少ないと、文章になっていないとみなす */
const MIN_JAPANESE_CHARS = 6;

export type ReasonProblem = "short" | "repeated" | "notSentence";

export interface ReasonCheck {
  ok: boolean;
  problem?: ReasonProblem;
  /** 画面に出す一言 */
  message?: string;
}

/**
 * @param subject 画面の一言で使う欄の名前（例：「理由」「目的」）
 * @param example 書き方の例（括弧の中）
 */
export function checkReason(
  reason: string,
  minLength: number,
  subject = "理由",
  example = "誰の、何を優先したのか",
): ReasonCheck {
  const text = reason.replace(IGNORED, "");
  if (text.length < minLength) {
    return { ok: false, problem: "short", message: `${subject}を${minLength}文字以上で書いてください` };
  }

  const counts = new Map<string, number>();
  for (const ch of text) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  const most = Math.max(...counts.values());
  if (counts.size < MIN_DISTINCT_CHARS || most / text.length > MAX_SAME_CHAR_RATIO) {
    return {
      ok: false,
      problem: "repeated",
      message: `同じ文字のくり返しになっています。${subject}を文章で書いてください（例：${example}）`,
    };
  }

  const japanese = (text.match(JAPANESE) ?? []).length - (text.match(SMALL_KANA) ?? []).length;
  if (japanese < MIN_JAPANESE_CHARS) {
    return {
      ok: false,
      problem: "notSentence",
      message: `${subject}を日本語の文章で書いてください（例：${example}）`,
    };
  }
  return { ok: true };
}
