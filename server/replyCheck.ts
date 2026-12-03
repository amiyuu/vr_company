/**
 * NPCの返答をプログラムで検証する（AIの出力をそのまま信用しない）。
 *
 * - 設定にない数値：NPCの「知っていること」・シナリオ共通の前提・プレーヤーの発言に
 *   出てこない「期間・金額・件数・日付」を話していないか
 * - 英単語の混入：設定に出てこない英単語（例：april、WELL）が混じっていないか
 * - 架空の人名：登場人物にいない「〇〇さん」を作っていないか
 */

export interface ReplyIssue {
  kind: "unknownNumber" | "foreignWord" | "unknownName";
  /** 問題になった表現（例：「6か月」「april」） */
  text: string;
}

const KANJI_DIGITS: Record<string, string> = {
  〇: "0", 一: "1", 二: "2", 三: "3", 四: "4", 五: "5", 六: "6", 七: "7", 八: "8", 九: "9",
};

/** 表記ゆれをそろえる（全角数字・漢数字・「ヶ月」「半年」など） */
function normalize(text: string): string {
  return (
    text
      // 全角数字 → 半角
      .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
      // 3,000 → 3000
      .replace(/(\d),(?=\d{3})/g, "$1")
      // 十・二十・十二 などの漢数字（99まで）
      .replace(/([一二三四五六七八九]?)十([一二三四五六七八九]?)/g, (_, a: string, b: string) =>
        String((a ? Number(KANJI_DIGITS[a]) : 1) * 10 + (b ? Number(KANJI_DIGITS[b]) : 0)),
      )
      .replace(/[〇一二三四五六七八九]/g, (c) => KANJI_DIGITS[c])
      .replace(/[ヶヵケカ]月|ヶ?か月|箇月|ヵ月/g, "か月")
      .replace(/半年/g, "6か月")
      // 4か月半 → 4.5か月（足し算の結果と比べるため）
      .replace(/(\d+)\s*か月半/g, (_, n: string) => `${Number(n) + 0.5}か月`)
      .replace(/(\d+)\s*年(間|分)/g, "$1年")
  );
}

/** 「数値＋単位」の表現を取り出す。例：「6か月」「300万円」「3000件」「4月」 */
const NUMBER_PATTERN =
  /(\d+(?:\.\d+)?)\s*(か月半|か月|週間|週|年|万円|億円|円|件|名|人|日|時間|月|割|%|％)/g;

function numberList(text: string): string[] {
  return [...normalize(text).matchAll(NUMBER_PATTERN)].map((m) => `${m[1]}${m[2]}`);
}

function numberTokens(text: string): Set<string> {
  return new Set(numberList(text));
}

/**
 * 設定にある数値どうしの合計（4つまで）も、話してよい数値に加える。
 * 例：基本の検索システム200万円＋ログイン連携50万円 → 250万円
 *     2か月＋1か月＋1か月＋テスト2週間 → 4.5か月（4か月半）
 * 設定に出てくる回数ぶんだけ足せる（同じ「1か月」が2回出てくれば2回足せる）。
 */
function addSums(list: string[]): Set<string> {
  const result = new Set(list);
  const groups: Record<string, number[]> = { 万円: [], か月: [] };
  for (const t of list) {
    const m = t.match(/^(\d+(?:\.\d+)?)(万円|か月|週間|週)$/);
    if (!m) continue;
    if (m[2] === "万円") groups["万円"].push(Number(m[1]));
    else if (m[2] === "か月") groups["か月"].push(Number(m[1]));
    // 2週間＝0.5か月、4週間＝1か月 として期間の合計に使う
    else groups["か月"].push(Number(m[1]) / 4);
  }
  for (const [unit, all] of Object.entries(groups)) {
    const values = all.slice(0, 16);
    const sums = new Set<number>();
    const walk = (start: number, count: number, total: number) => {
      if (count >= 2) sums.add(Math.round(total * 100) / 100);
      if (count === 4) return;
      for (let i = start; i < values.length; i++) walk(i + 1, count + 1, total + values[i]);
    };
    walk(0, 0, 0);
    for (const v of sums) result.add(`${v}${unit}`);
  }
  return result;
}

/** 登場人物の名字。これ以外の「〇〇さん」は作り話の可能性がある */
const KNOWN_NAMES = new Set(["佐藤", "山本", "鈴木", "田中"]);
/** 「さん」が付いても人名ではない語 */
const NOT_NAMES = new Set(["司書", "職員", "業者", "先生", "学生", "教員", "院生", "担当", "利用", "部長", "大学", "図書", "現場", "顧客", "開発"]);
// 前が漢字でない2文字の漢字＋「さん／様」（「担当者様」の「当者」を拾わないため）
const NAME_PATTERN = /(?<![一-龥])([一-龥]{2})(?:さん|様)/g;

/** 2文字以上の英単語 */
const WORD_PATTERN = /[A-Za-z]{2,}/g;

function englishWords(text: string): Set<string> {
  return new Set([...text.matchAll(WORD_PATTERN)].map((m) => m[0].toLowerCase()));
}

/**
 * 中国語の混入（AIモデルが中国語に切り替わることがある）。
 * 日本語では使わない簡体字・中国語の助詞・全角カンマ「，」で判定する。
 */
const CHINESE_PATTERN = /[处时间认论还这们说现发问关应该约么为过对业东务从开个吗呢详细]|，/;

/** 設定に出てこなくても使ってよい一般的な略語 */
const COMMON_WORDS = new Set(["pdf", "ocr", "excel", "ai", "id", "it", "web", "ok", "pc", "sso"]);

/**
 * @param reply   NPCの返答
 * @param allowedSources  使ってよい情報源（NPCの設定・共通の前提・プレーヤーの発言など）
 */
export function checkReply(reply: string, allowedSources: string[]): ReplyIssue[] {
  const source = allowedSources.join("\n");
  const allowedNumbers = addSums(numberList(source));
  const allowedWords = englishWords(source);

  const issues: ReplyIssue[] = [];
  for (const token of numberTokens(reply)) {
    if (!allowedNumbers.has(token)) issues.push({ kind: "unknownNumber", text: token });
  }
  for (const word of englishWords(reply)) {
    if (!allowedWords.has(word) && !COMMON_WORDS.has(word)) {
      issues.push({ kind: "foreignWord", text: word });
    }
  }
  for (const m of reply.matchAll(NAME_PATTERN)) {
    if (!KNOWN_NAMES.has(m[1]) && !NOT_NAMES.has(m[1])) {
      issues.push({ kind: "unknownName", text: `${m[1]}さん` });
    }
  }
  const chinese = reply.match(CHINESE_PATTERN);
  if (chinese) issues.push({ kind: "foreignWord", text: chinese[0] });
  return issues;
}

/** 作り直しを頼むときにAIへ伝える注意 */
export function describeIssues(issues: ReplyIssue[]): string {
  const numbers = issues.filter((i) => i.kind === "unknownNumber").map((i) => `「${i.text}」`);
  const words = issues.filter((i) => i.kind === "foreignWord").map((i) => `「${i.text}」`);
  const names = issues.filter((i) => i.kind === "unknownName").map((i) => `「${i.text}」`);
  const lines: string[] = [];
  if (numbers.length > 0) {
    lines.push(
      `直前の回答案に、あなたの設定にない数値 ${numbers.join("・")} が含まれていました。あなたが知らない数値です。推測で数値を言わず、分からないことは「分からない」と伝えて担当者を案内してください。`,
    );
  }
  if (words.length > 0) {
    lines.push(
      `直前の回答案に日本語ではない表現 ${words.join("・")} が含まれていました。英語や中国語を使わず、日本語だけで話してください。`,
    );
  }
  if (names.length > 0) {
    lines.push(
      `直前の回答案に、登場人物にいない名前 ${names.join("・")} が含まれていました。登場人物は佐藤部長・山本さん（顧客）・鈴木さん（図書館）・田中さん（エンジニア）だけです。`,
    );
  }
  return lines.join("\n");
}
